import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import Archive from "./archive.js";
import { json, download } from "./engine.js";
import { listMods, atomicApply, storedMod } from "./mods.js";
import { writeModIndex, modFilename } from "./mod-storage.js";
import { hashes, inspectJar, validateDependencies } from "./mod-inspect.js";
import { loaderOf, verifyHash } from "./utils.js";
import { readPackContext } from "./pack-context.js";
const API = "https://api.modrinth.com/v2";
const snapshot = (mods, index) =>
  crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        files: mods
          .map((m) => [m.filename, m.sha512 || null])
          .sort((a, b) => a[0].localeCompare(b[0])),
        profile: index.profile || null,
        pack: index.packSync?.versionId || null,
      }),
    )
    .digest("hex");
export const profileOf = (i) =>
  Object.fromEntries(
    [
      "minecraft",
      "loader",
      "loaderVersion",
      "source",
      "projectId",
      "versionId",
    ].map((k) => [k, i[k] ?? null]),
  );
function sameFile(file, mod) {
  return file.sha512
    ? file.sha512 === mod?.sha512
    : !!file.sha1 && file.sha1 === mod?.sha1;
}
async function lookup(files, request) {
  const found = new Map();
  for (const algorithm of ["sha512", "sha1"]) {
    const values = [
      ...new Set(
        files
          .filter((f) => algorithm === "sha512" || !f.sha512)
          .map((f) => f[algorithm])
          .filter(Boolean),
      ),
    ];
    for (let offset = 0; offset < values.length; offset += 200) {
      const result = await request(API + "/version_files", undefined, {
        body: { algorithm, hashes: values.slice(offset, offset + 200) },
      });
      for (const [hash, version] of Object.entries(result))
        if (version?.project_id && version?.id)
          found.set(algorithm + ":" + hash, version);
    }
  }
  return (file) =>
    found.get((file.sha512 ? "sha512:" : "sha1:") + (file.sha512 || file.sha1));
}
async function projectDetails(ids, request) {
  const result = new Map();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let offset = 0; offset < unique.length; offset += 100) {
    const list = await request(
      API +
        "/projects?" +
        new URLSearchParams({
          ids: JSON.stringify(unique.slice(offset, offset + 100)),
        }),
    );
    for (const p of list) result.set(p.id, p);
  }
  return result;
}
function modEntries(manifest, archive) {
  if (
    manifest.game !== "minecraft" ||
    manifest.formatVersion !== 1 ||
    !Array.isArray(manifest.files)
  )
    throw new Error("Неподдерживаемый формат модпака Modrinth.");
  const files = new Map();
  for (const f of manifest.files.filter(
    (f) =>
      f.env?.client !== "unsupported" &&
      f.path?.startsWith("mods/") &&
      f.path.toLowerCase().endsWith(".jar"),
  )) {
    const filename = modFilename(f.path.slice(5));
    if (!f.hashes?.sha512 && !f.hashes?.sha1)
      throw new Error(`В манифесте нет контрольной суммы ${filename}.`);
    if (files.has(filename))
      throw new Error("Манифест содержит повторяющиеся файлы модов.");
    files.set(filename, {
      filename,
      sha1: f.hashes.sha1,
      sha512: f.hashes.sha512,
      downloads: f.downloads,
      env: f.env,
    });
  }
  for (const prefix of ["overrides/mods/", "client-overrides/mods/"])
    for (const entry of archive
      .getEntries()
      .filter(
        (e) =>
          e.entryName.startsWith(prefix) &&
          !e.isDirectory &&
          e.entryName.toLowerCase().endsWith(".jar"),
      )) {
      const filename = modFilename(entry.entryName.slice(prefix.length));
      const data = entry.getData();
      files.set(filename, {
        filename,
        ...hashes(data),
        inlineEntry: entry.entryName,
      });
    }
  return [...files.values()];
}
const archiveFilter = (name) =>
  name === "modrinth.index.json" ||
  (/^(client-)?overrides\/mods\//.test(name) &&
    name.toLowerCase().endsWith(".jar"));
export function createModrinthSync({
  request = json,
  fetchFile = download,
  now = () => Date.now(),
} = {}) {
  const plans = new Map();
  async function recognize(root) {
    const { mods, index } = await listMods(root);
    const before = snapshot(mods, index);
    const find = await lookup(mods, request);
    const details = await projectDetails(
      mods.map((m) => find(m)?.project_id),
      request,
    );
    let matched = 0,
      linked = 0;
    const unmatched = [];
    for (const mod of mods) {
      const v = find(mod);
      const p = v && details.get(v.project_id);
      if (!v || p?.project_type !== "mod") {
        unmatched.push({ filename: mod.filename, name: mod.name });
        continue;
      }
      matched++;
      if (
        mod.source === "modrinth" &&
        mod.projectId === v.project_id &&
        mod.versionId === v.id
      )
        continue;
      if (mod.projectId && mod.source !== "modrinth")
        mod.alternateSources = {
          ...mod.alternateSources,
          [mod.source]: { projectId: mod.projectId, versionId: mod.versionId },
        };
      Object.assign(mod, {
        source: "modrinth",
        projectId: v.project_id,
        versionId: v.id,
        name: p.title || mod.name,
        version: v.version_number || mod.version,
        date: v.date_published,
        icon: p.icon_url,
        env: mod.env || { client: p.client_side, server: p.server_side },
      });
      linked++;
    }
    const current = await listMods(root);
    if (snapshot(current.mods, current.index) !== before)
      throw new Error("Состав сборки изменился. Повторите синхронизацию.");
    await writeModIndex(root, {
      ...index,
      files: mods.map(storedMod),
      lastModrinthScan: new Date(now()).toISOString(),
    });
    return {
      matched,
      linked,
      alreadyLinked: matched - linked,
      total: mods.length,
      unmatched,
    };
  }
  async function versions(root, instance) {
    const { index } = await listMods(root);
    const projectId =
      index.packSync?.projectId ||
      (instance.source === "modrinth" ? instance.projectId : null);
    if (!projectId) return { available: false, versions: [] };
    const project = await request(
      API + "/project/" + encodeURIComponent(projectId),
    );
    if (project.project_type !== "modpack")
      return { available: false, versions: [] };
    const list = await request(
      API +
        "/project/" +
        encodeURIComponent(project.id) +
        "/version?" +
        new URLSearchParams({
          game_versions: JSON.stringify([instance.minecraft]),
          loaders: JSON.stringify([instance.loader.toLowerCase()]),
        }),
    );
    return {
      available: true,
      project: { id: project.id, name: project.title, icon: project.icon_url },
      currentVersion: index.packSync?.versionId || instance.versionId,
      versions: list
        .filter(
          (v) =>
            v.game_versions.includes(instance.minecraft) &&
            v.loaders.includes(instance.loader.toLowerCase()) &&
            v.files.some((f) => f.filename.endsWith(".mrpack")),
        )
        .sort(
          (a, b) => Date.parse(b.date_published) - Date.parse(a.date_published),
        )
        .map((v) => ({
          id: v.id,
          name: v.name,
          number: v.version_number,
          date: v.date_published,
          release: v.version_type === "release",
        })),
    };
  }
  async function preview(root, instance, versionId) {
    for (const [id, p] of plans) if (p.expires < now()) plans.delete(id);
    const info = await versions(root, instance);
    if (!info.available)
      throw new Error(
        "Эта сборка не связана с исходным модпаком Modrinth. Используйте привязку отдельных модов.",
      );
    if (!info.versions.some((v) => v.id === versionId))
      throw new Error(
        "Версия модпака не подходит для Minecraft и загрузчика этой сборки.",
      );
    const version = await request(
      API + "/version/" + encodeURIComponent(versionId),
    );
    if (version.project_id !== info.project.id)
      throw new Error("Версия принадлежит другому модпаку.");
    const file =
      version.files.find((f) => f.primary && f.filename.endsWith(".mrpack")) ||
      version.files.find((f) => f.filename.endsWith(".mrpack"));
    if (!file?.hashes?.sha512 && !file?.hashes?.sha1)
      throw new Error("Нет контрольной суммы архива модпака.");
    const cache = path.join(root, ".aurora-mods", "packs");
    await fs.mkdir(cache, { recursive: true });
    const archiveFile =
      crypto
        .createHash("sha256")
        .update(file.hashes.sha512 || file.hashes.sha1)
        .digest("hex") + ".mrpack";
    const archivePath = path.join(cache, archiveFile);
    try {
      verifyHash(await fs.readFile(archivePath), file.hashes);
    } catch {
      await fetchFile(file.url, archivePath, file.hashes);
    }
    const data = await fs.readFile(archivePath);
    verifyHash(data, file.hashes);
    const archive = new Archive(data, { filter: archiveFilter });
    const manifest = JSON.parse(
      archive.getEntry("modrinth.index.json")?.getData().toString() || "null",
    );
    if (!manifest?.dependencies)
      throw new Error("Архив не содержит манифест Minecraft.");
    const targetLoader = loaderOf(manifest.dependencies);
    if (
      manifest.dependencies.minecraft !== instance.minecraft ||
      targetLoader.loader !== instance.loader
    )
      throw new Error(
        "Синхронизация не меняет Minecraft или тип загрузчика. Выберите совместимую версию модпака.",
      );
    const { mods, index } = await listMods(root);
    const baseline = await readPackContext(root);
    const baseArchive = new Archive(await fs.readFile(baseline.archivePath), {
      filter: archiveFilter,
    });
    const before = modEntries(baseline.manifest, baseArchive);
    const after = modEntries(manifest, archive);
    const find = await lookup([...before, ...after, ...mods], request);
    const details = await projectDetails(
      after.map((f) => find(f)?.project_id),
      request,
    );
    for (const item of [...before, ...after]) {
      const v = find(item);
      if (v) {
        item.projectId = v.project_id;
        item.versionId = v.id;
        item.version = v.version_number || v.name;
        item.date = v.date_published;
        item.name = details.get(v.project_id)?.title || v.name;
        item.icon = details.get(v.project_id)?.icon_url;
      }
    }
    const localProject = (mod) =>
      mod.source === "modrinth" ? mod.projectId : find(mod)?.project_id;
    const originalFor = (mod) =>
      before.find(
        (f) =>
          f.filename === mod.filename ||
          (f.projectId && f.projectId === localProject(mod)),
      );
    const used = new Set();
    const changes = [];
    for (const target of after) {
      const candidates = mods.filter(
        (m) =>
          m.filename === target.filename ||
          (target.projectId && localProject(m) === target.projectId),
      );
      if (candidates.length > 1)
        throw new Error(
          `Несколько локальных файлов соответствуют ${target.name || target.filename}. Устраните дубликаты перед синхронизацией.`,
        );
      const current = candidates[0];
      if (current) used.add(current.filename);
      if (current && sameFile(target, current)) continue;
      const original = current && originalFor(current);
      const conflict = !!current && (!original || !sameFile(original, current));
      changes.push({
        type: current ? "replace" : "add",
        filename: target.filename,
        name: target.name || current?.name || target.filename,
        current: current
          ? { filename: current.filename, version: current.version }
          : null,
        next: target.version || "Версия из модпака",
        conflict,
        target,
      });
    }
    for (const current of mods.filter((m) => !used.has(m.filename))) {
      const original = originalFor(current);
      if (!original) continue;
      changes.push({
        type: "remove",
        filename: current.filename,
        name: current.name,
        current: { filename: current.filename, version: current.version },
        next: null,
        conflict: !sameFile(original, current),
      });
    }
    const profile = {
      ...profileOf(instance),
      ...targetLoader,
      versionId: version.id,
      projectId: info.project.id,
      source: "modrinth",
    };
    const token = crypto.randomUUID();
    const plan = {
      root,
      instanceId: instance.id,
      expires: now() + 10 * 60 * 1000,
      snapshot: snapshot(mods, index),
      changes,
      profile,
      version: { id: version.id, name: version.name },
      project: info.project,
      manifest,
      archivePath,
      archiveFile,
      archiveHashes: file.hashes,
    };
    plans.set(token, plan);
    const preserved = mods
      .filter(
        (m) =>
          !changes.some((c) => c.current?.filename === m.filename) &&
          !originalFor(m),
      )
      .map((m) => ({ name: m.name, filename: m.filename }));
    return {
      token,
      version: plan.version,
      project: info.project,
      changes: changes.map(({ target, ...publicChange }) => publicChange),
      preserved,
      counts: {
        add: changes.filter((c) => c.type === "add").length,
        replace: changes.filter((c) => c.type === "replace").length,
        remove: changes.filter((c) => c.type === "remove").length,
        conflicts: changes.filter((c) => c.conflict).length,
      },
      loaderChange:
        instance.loaderVersion !== profile.loaderVersion
          ? {
              loader: instance.loader,
              from: instance.loaderVersion,
              to: profile.loaderVersion,
            }
          : null,
    };
  }
  async function apply(root, instance, token, replaceLocalChanges = false) {
    const plan = plans.get(token);
    if (
      !plan ||
      plan.root !== root ||
      plan.instanceId !== instance.id ||
      plan.expires < now()
    )
      throw new Error("Предпросмотр устарел. Сравните состав модов еще раз.");
    if (plan.changes.some((c) => c.conflict) && replaceLocalChanges !== true)
      throw new Error(
        "Есть локально измененные моды. Подтвердите их замену после просмотра изменений.",
      );
    const { mods, index } = await listMods(root);
    if (snapshot(mods, index) !== plan.snapshot)
      throw new Error(
        "Файлы сборки изменились после сравнения. Постройте новый список изменений.",
      );
    const data = await fs.readFile(plan.archivePath);
    verifyHash(data, plan.archiveHashes);
    const archive = new Archive(data, { filter: archiveFilter });
    const stage = path.join(
      root,
      ".aurora-mods",
      "staging-" + crypto.randomUUID(),
    );
    await fs.mkdir(stage, { recursive: true });
    try {
      const staged = [];
      const removed = plan.changes
        .filter((c) => c.current)
        .map((c) => c.current.filename);
      for (const change of plan.changes.filter((c) => c.type !== "remove")) {
        const target = change.target;
        const dest = path.join(stage, modFilename(target.filename));
        if (target.inlineEntry) {
          const entry = archive.getEntry(target.inlineEntry);
          if (!entry) throw new Error("В архиве отсутствует файл мода.");
          await fs.writeFile(dest, entry.getData());
        } else {
          if (!target.downloads?.length)
            throw new Error("Нет адреса скачивания " + target.filename);
          await fetchFile(target.downloads[0], dest, {
            sha512: target.sha512,
            sha1: target.sha1,
          });
        }
        const bytes = await fs.readFile(dest);
        verifyHash(bytes, { sha512: target.sha512, sha1: target.sha1 });
        staged.push({
          ...inspectJar(bytes, target.filename),
          ...target,
          ...hashes(bytes),
          source: "modrinth",
          stagedPath: dest,
        });
      }
      const actual = await listMods(root);
      if (snapshot(actual.mods, actual.index) !== plan.snapshot)
        throw new Error(
          "Файлы сборки изменились во время скачивания. Сравните состав еще раз.",
        );
      validateDependencies(
        [...mods.filter((m) => !removed.includes(m.filename)), ...staged],
        plan.profile,
      );
      const beforeIndex = {
        ...index,
        profile: index.profile || profileOf(instance),
      };
      const result = await atomicApply(
        root,
        mods,
        beforeIndex,
        staged,
        removed,
        {
          kind: "modrinth-pack-sync",
          indexPatch: {
            profile: plan.profile,
            packSync: {
              projectId: plan.project.id,
              versionId: plan.version.id,
              versionName: plan.version.name,
              manifest: plan.manifest,
              archiveFile: plan.archiveFile,
              archiveHashes: plan.archiveHashes,
              syncedAt: new Date(now()).toISOString(),
            },
          },
        },
      );
      plans.delete(token);
      return {
        ...result,
        version: plan.version,
        counts: {
          added: plan.changes.filter((c) => c.type === "add").length,
          updated: plan.changes.filter((c) => c.type === "replace").length,
          removed: plan.changes.filter((c) => c.type === "remove").length,
        },
      };
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  }
  return { recognize, versions, preview, apply };
}
