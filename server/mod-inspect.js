import { parseModJson } from "./mod-json.js";
import crypto from "node:crypto";
import semver from "semver";
import { parse as parseToml } from "smol-toml";
import Archive from "./archive.js";
const entries = [
  "fabric.mod.json",
  "quilt.mod.json",
  "META-INF/mods.toml",
  "META-INF/neoforge.mods.toml",
  "META-INF/MANIFEST.MF",
  "META-INF/jarjar/metadata.json",
];
const text = (archive, name) =>
  archive.getEntry(name)?.getData().toString("utf8");
const people = (value) =>
  Array.isArray(value)
    ? value
        .map((x) => (typeof x === "string" ? x : x.name))
        .filter(Boolean)
        .join(", ")
    : typeof value === "object"
      ? Object.keys(value || {}).join(", ")
      : String(value || "");
export function hashes(data) {
  return {
    sha1: crypto.createHash("sha1").update(data).digest("hex"),
    sha512: crypto.createHash("sha512").update(data).digest("hex"),
  };
}
export function inspectJar(data, filename, depth = 0) {
  const zip = new Archive(data, { entries });
  const records = [];
  const nested = [];
  let title, description, author, version, environment;
  const fabric = text(zip, "fabric.mod.json");
  const quilt = text(zip, "quilt.mod.json");
  if (fabric) {
    const m = parseModJson(fabric);
    title = m.name || m.id;
    description = m.description;
    author = people(m.authors);
    version = m.version;
    environment = m.environment;
    if (m.id)
      records.push({
        id: m.id,
        version: String(m.version || ""),
        depends: m.depends || {},
        breaks: m.breaks || {},
      });
    for (const id of m.provides || [])
      records.push({ id, version: String(m.version || ""), depends: {} });
    nested.push(...(m.jars || []).map((x) => x.file));
  } else if (quilt) {
    const m = parseModJson(quilt).quilt_loader || {};
    title = m.metadata?.name || m.id;
    description = m.metadata?.description;
    author = people(m.metadata?.contributors);
    version = m.version;
    const depends = Object.fromEntries(
      (m.depends || [])
        .filter((d) => d.id && !d.optional && !d.unless)
        .map((d) => [d.id, d.versions || "*"]),
    );
    if (m.id)
      records.push({ id: m.id, version: String(m.version || ""), depends });
    for (const p of m.provides || [])
      if (p.id)
        records.push({
          id: p.id,
          version: String(p.version || m.version || ""),
          depends: {},
        });
    nested.push(
      ...(m.jars || []).map((x) => (typeof x === "string" ? x : x.file)),
    );
  } else {
    const toml =
      text(zip, "META-INF/neoforge.mods.toml") ||
      text(zip, "META-INF/mods.toml");
    if (toml) {
      const m = parseToml(toml);
      const implementation = text(zip, "META-INF/MANIFEST.MF")
        ?.match(/^Implementation-Version:\s*(.+)$/m)?.[1]
        ?.trim();
      for (const mod of m.mods || []) {
        const v = String(mod.version || "").replace(
          "${file.jarVersion}",
          implementation || "",
        );
        const depends = Object.fromEntries(
          (m.dependencies?.[mod.modId] || [])
            .filter(
              (d) =>
                d.mandatory !== false &&
                !["optional", "incompatible", "discouraged"].includes(d.type),
            )
            .map((d) => [d.modId, d.versionRange || "*"]),
        );
        if (mod.modId) records.push({ id: mod.modId, version: v, depends });
        title ||= mod.displayName || mod.modId;
        description ||= mod.description;
        author ||= mod.authors;
        version ||= v;
      }
    }
  }
  const jarjar = text(zip, "META-INF/jarjar/metadata.json");
  if (jarjar)
    nested.push(...(parseModJson(jarjar).jars || []).map((j) => j.path));
  if (depth < 3 && nested.length) {
    if (nested.length > 300)
      throw new Error("Слишком много вложенных библиотек в моде");
    const children = new Archive(data, { entries: nested.filter(Boolean) });
    for (const name of nested.filter(Boolean)) {
      const child = children.getEntry(name);
      if (child) {
        try {
          records.push(
            ...inspectJar(child.getData(), name, depth + 1).records.map(
              (r) => ({ ...r, embedded: true }),
            ),
          );
        } catch {
          /* Non-mod bundled libraries have no Minecraft metadata. */
        }
      }
    }
  }
  return {
    name: title || filename.replace(/\.jar$/i, ""),
    version: String(version || ""),
    description: String(description || ""),
    author: people(author),
    environment,
    records,
    modIds: records.map((r) => r.id),
  };
}
function normalized(value) {
  return semver.valid(value, { loose: true }) || semver.coerce(value)?.version;
}
export function matchesRange(version, range) {
  if (Array.isArray(range)) {
    const matches = range.map((r) => matchesRange(version, r));
    return matches.includes(true)
      ? true
      : matches.every((x) => x === false)
        ? false
        : null;
  }
  if (typeof range !== "string") return null;
  if (range === "*" || !range) return true;
  const value = normalized(version);
  if (!value) return null;
  const maven = range.match(/^([[(])([^,]*),([^\])]*)([\])])$/);
  if (maven) {
    const [, left, min, max, right] = maven;
    const lower = min.trim() ? normalized(min.trim()) : null,
      upper = max.trim() ? normalized(max.trim()) : null;
    if ((min.trim() && !lower) || (max.trim() && !upper)) return null;
    return (
      (!lower ||
        (left === "[" ? semver.gte(value, lower) : semver.gt(value, lower))) &&
      (!upper ||
        (right === "]" ? semver.lte(value, upper) : semver.lt(value, upper)))
    );
  }
  const exact = range.match(/^\[([^,]+)\]$/);
  if (exact) return normalized(exact[1]) === value;
  const valid = semver.validRange(range, { loose: true });
  return valid
    ? semver.satisfies(value, valid, { includePrerelease: true, loose: true })
    : null;
}
export function validateDependencies(
  mods,
  instance,
  { requirements = true } = {},
) {
  const versions = new Map();
  const owners = new Map();
  for (const mod of mods)
    for (const r of mod.records || []) {
      const old = owners.get(r.id);
      if (
        old &&
        old.filename !== mod.filename &&
        !old.record.embedded &&
        !r.embedded
      )
        throw new Error(
          `Дубликат мода ${r.id}: ${old.filename} и ${mod.filename}`,
        );
      let use = !old || (!r.embedded && old.record.embedded);
      if (old?.record.embedded && r.embedded) {
        const currentVersion = normalized(old.record.version),
          candidateVersion = normalized(r.version);
        use =
          !!candidateVersion &&
          (!currentVersion || semver.gt(candidateVersion, currentVersion));
      }
      if (use) {
        owners.set(r.id, { filename: mod.filename, record: r });
        versions.set(r.id, r.version);
      }
    }
  if (!requirements) return;
  versions.set("minecraft", instance.minecraft);
  const loaderIds = {
    Fabric: ["fabricloader"],
    Quilt: ["quilt_loader", "quiltloader", "fabricloader"],
    Forge: ["forge"],
    NeoForge: ["neoforge"],
  };
  for (const id of loaderIds[instance.loader] || [])
    versions.set(id, instance.loaderVersion || "");
  for (const mod of mods)
    for (const r of mod.records || []) {
      if (r.embedded && owners.get(r.id)?.record !== r) continue;
      for (const [id, range] of Object.entries(r.depends || {})) {
        if (["java", "javafml", "lowcodefml"].includes(id)) continue;
        if (!versions.has(id))
          throw new Error(
            `${mod.name}: нужна зависимость ${id}. Добавьте ее в сборку.`,
          );
        if (matchesRange(versions.get(id), range) === false)
          throw new Error(
            `${mod.name}: требуется ${id} ${Array.isArray(range) ? range.join(" или ") : range}, установлена ${versions.get(id)}. Изменения не применены.`,
          );
      }
      for (const [id, range] of Object.entries(r.breaks || {}))
        if (versions.has(id) && matchesRange(versions.get(id), range) === true)
          throw new Error(
            `${mod.name} несовместим с ${id} ${versions.get(id)}.`,
          );
    }
}
