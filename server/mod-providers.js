import { json } from "./engine.js";
const MR = "https://api.modrinth.com/v2";
const CF = "https://api.curseforge.com/v1";
const loaderCodes = { Forge: 1, Fabric: 4, Quilt: 5, NeoForge: 6 };
const id = (value) => encodeURIComponent(String(value));
export const loaderKey = (instance) => instance.loader.toLowerCase();
function requireSource(source, key) {
  if (!["modrinth", "curseforge"].includes(source))
    throw new Error("Неизвестный источник модов");
  if (source === "curseforge" && !key)
    throw new Error("Добавьте API-ключ CurseForge в настройках.");
}
export function compatible(version, source, instance) {
  if (source === "modrinth")
    return (
      version.game_versions?.includes(instance.minecraft) &&
      version.loaders?.includes(loaderKey(instance))
    );
  return (
    !version.isServerPack &&
    version.gameVersions?.includes(instance.minecraft) &&
    version.gameVersions?.some((x) => x.toLowerCase() === loaderKey(instance))
  );
}
export function releaseVersion(version, source) {
  return source === "modrinth"
    ? version.version_type === "release"
    : version.releaseType === 1;
}
export function versionDate(version, source) {
  return source === "modrinth" ? version.date_published : version.fileDate;
}
export function publicVersion(v, source) {
  return {
    id: String(v.id),
    name: source === "modrinth" ? v.version_number || v.name : v.displayName,
    date: versionDate(v, source),
    release: releaseVersion(v, source),
  };
}
export async function modCatalog(
  instance,
  { source = "modrinth", q = "", offset = 0 },
  key,
) {
  requireSource(source, key);
  if (instance.loader === "Vanilla")
    throw new Error("Сначала установите загрузчик модов.");
  if (source === "modrinth") {
    const params = new URLSearchParams({
      query: String(q).slice(0, 100),
      offset: String(Math.max(0, Number(offset) || 0)),
      limit: "20",
      index: "downloads",
      facets: JSON.stringify([
        ["project_type:mod"],
        [`versions:${instance.minecraft}`],
        [`categories:${loaderKey(instance)}`],
      ]),
    });
    const data = await json(MR + "/search?" + params);
    return {
      total: data.total_hits,
      hits: data.hits.map((p) => ({
        id: p.project_id,
        name: p.title,
        description: p.description,
        icon: p.icon_url,
        author: p.author,
        downloads: p.downloads,
        source,
      })),
    };
  }
  const params = new URLSearchParams({
    gameId: "432",
    classId: "6",
    searchFilter: String(q).slice(0, 100),
    gameVersion: instance.minecraft,
    modLoaderType: String(loaderCodes[instance.loader]),
    pageSize: "20",
    index: String(Math.max(0, Number(offset) || 0)),
    sortField: "6",
    sortOrder: "desc",
  });
  const data = await json(CF + "/mods/search?" + params, key);
  return {
    total: data.pagination.totalCount,
    hits: data.data.map((p) => ({
      id: String(p.id),
      name: p.name,
      description: p.summary,
      icon: p.logo?.url,
      author: p.authors?.map((a) => a.name).join(", "),
      downloads: p.downloadCount,
      source,
    })),
  };
}
export function createProvider(
  instance,
  key,
  request = json,
  { relaxed = false } = {},
) {
  const projects = new Map();
  const versionLists = new Map();
  async function project(source, projectId) {
    requireSource(source, key);
    const ref = source + ":" + projectId;
    if (!projects.has(ref))
      projects.set(
        ref,
        (async () => {
          const p =
            source === "modrinth"
              ? await request(MR + "/project/" + id(projectId))
              : (await request(CF + "/mods/" + id(projectId), key)).data;
          if (
            source === "modrinth"
              ? p.project_type !== "mod" ||
                (!relaxed && p.client_side === "unsupported")
              : p.gameId !== 432 || p.classId !== 6
          )
            throw new Error(
              "Этот проект не является клиентским модом Minecraft.",
            );
          return {
            id: String(p.id),
            name: source === "modrinth" ? p.title : p.name,
            icon: source === "modrinth" ? p.icon_url : p.logo?.url,
            description: source === "modrinth" ? p.description : p.summary,
            env:
              source === "modrinth"
                ? { client: p.client_side, server: p.server_side }
                : undefined,
          };
        })(),
      );
    return projects.get(ref);
  }
  async function versions(source, projectId) {
    requireSource(source, key);
    const ref = source + ":" + projectId;
    if (!versionLists.has(ref))
      versionLists.set(
        ref,
        (async () => {
          let data;
          if (source === "modrinth")
            data = await request(
              MR +
                "/project/" +
                id(projectId) +
                "/version?" +
                new URLSearchParams({
                  ...(!relaxed
                    ? {
                        game_versions: JSON.stringify([instance.minecraft]),
                        loaders: JSON.stringify([loaderKey(instance)]),
                      }
                    : {}),
                }),
            );
          else {
            data = [];
            for (let offset = 0; offset < 10000; offset += 50) {
              const response = await request(
                CF +
                  "/mods/" +
                  id(projectId) +
                  "/files?" +
                  new URLSearchParams({
                    ...(!relaxed
                      ? {
                          gameVersion: instance.minecraft,
                          modLoaderType: String(loaderCodes[instance.loader]),
                        }
                      : {}),
                    pageSize: "50",
                    index: String(offset),
                  }),
                key,
              );
              data.push(...response.data);
              if (
                response.data.length < 50 ||
                offset + 50 >= response.pagination?.totalCount
              )
                break;
            }
          }
          return data
            .filter(
              (v) =>
                (relaxed || compatible(v, source, instance)) &&
                (source === "modrinth"
                  ? v.files.some((f) =>
                      f.filename?.toLowerCase().endsWith(".jar"),
                    )
                  : v.fileName?.toLowerCase().endsWith(".jar")),
            )
            .sort(
              (a, b) =>
                Date.parse(versionDate(b, source)) -
                Date.parse(versionDate(a, source)),
            );
        })(),
      );
    return versionLists.get(ref);
  }
  async function version(source, projectId, versionId) {
    requireSource(source, key);
    const data =
      source === "modrinth"
        ? await request(MR + "/version/" + id(versionId))
        : (
            await request(
              CF + "/mods/" + id(projectId) + "/files/" + id(versionId),
              key,
            )
          ).data;
    if (
      String(source === "modrinth" ? data.project_id : data.modId) !==
        String(projectId) ||
      (!relaxed && !compatible(data, source, instance))
    )
      throw new Error(
        `Версия мода не подходит для Minecraft ${instance.minecraft} и ${instance.loader}.`,
      );
    return data;
  }
  async function candidate(source, projectId, v) {
    const p = await project(source, projectId);
    let file =
      source === "modrinth"
        ? v.files.find(
            (f) => f.primary && f.filename.toLowerCase().endsWith(".jar"),
          ) || v.files.find((f) => f.filename.toLowerCase().endsWith(".jar"))
        : {
            filename: v.fileName,
            url: v.downloadUrl,
            hashes: { sha1: v.hashes?.find((h) => h.algo === 1)?.value },
          };
    if (!file) throw new Error("У версии нет JAR-файла мода.");
    file = { ...file };
    if (source === "curseforge" && !file.url)
      file.url = (
        await request(
          CF +
            "/mods/" +
            id(projectId) +
            "/files/" +
            id(v.id) +
            "/download-url",
          key,
        )
      ).data;
    if (!file.url)
      throw new Error(`Автор ${p.name} запретил автоматическое скачивание.`);
    if (!file.hashes?.sha1 && !file.hashes?.sha512)
      throw new Error(`У ${p.name} отсутствует контрольная сумма файла.`);
    const dependencies =
      source === "modrinth"
        ? (v.dependencies || [])
            .filter((d) => d.dependency_type === "required")
            .map((d) => ({
              source,
              projectId: d.project_id,
              versionId: d.version_id,
              filename: d.file_name,
            }))
        : (v.dependencies || [])
            .filter((d) => d.relationType === 3)
            .map((d) => ({ source, projectId: String(d.modId) }));
    const incompatible =
      source === "modrinth"
        ? (v.dependencies || [])
            .filter((d) => d.dependency_type === "incompatible")
            .map((d) => ({ projectId: d.project_id, versionId: d.version_id }))
        : (v.dependencies || [])
            .filter((d) => d.relationType === 5)
            .map((d) => ({ projectId: String(d.modId) }));
    return {
      ...p,
      projectId: String(projectId),
      source,
      versionId: String(v.id),
      version:
        source === "modrinth" ? v.version_number || v.name : v.displayName,
      date: versionDate(v, source),
      file,
      dependencies,
      incompatible,
    };
  }
  async function best(source, projectId) {
    if (relaxed) {
      const recommended = await createProvider(instance, key, request).best(
        source,
        projectId,
      );
      if (recommended) return recommended;
    }
    const list = await versions(source, projectId);
    return (
      list.find((v) => releaseVersion(v, source)) ||
      (relaxed ? list[0] : null) ||
      null
    );
  }
  return { project, versions, version, candidate, best };
}
export async function identifyMods(
  root,
  inventory,
  index,
  key,
  request = json,
) {
  const unknown = inventory.filter((m) => !m.projectId);
  const warnings = [];
  if (unknown.length) {
    try {
      const known = await request(MR + "/version_files", undefined, {
        body: { hashes: unknown.map((m) => m.sha512), algorithm: "sha512" },
      });
      for (const mod of unknown)
        if (known[mod.sha512]) {
          const v = known[mod.sha512];
          Object.assign(mod, {
            source: "modrinth",
            projectId: String(v.project_id),
            versionId: String(v.id),
            version: v.version_number || mod.version,
            date: v.date_published,
          });
        }
    } catch (e) {
      warnings.push("Modrinth: " + e.message);
    }
  }
  // Older CurseForge packs predate Aurora's per-file index. Recover their exact file IDs from the original manifest.
  if (key && inventory.some((m) => !m.projectId)) {
    try {
      const { default: Archive } = await import("./archive.js");
      const zip = new Archive(
        (await import("node:path")).join(root, ".pack.zip"),
        { entries: ["manifest.json"] },
      );
      const entry = zip.getEntry("manifest.json");
      if (entry) {
        const manifest = JSON.parse(entry.getData().toString());
        const ids = (manifest.files || []).map((f) => f.fileID);
        for (let start = 0; start < ids.length; start += 100) {
          const result = await request(CF + "/mods/files", key, {
            body: { fileIds: ids.slice(start, start + 100) },
          });
          for (const file of result.data) {
            const sha1 = file.hashes?.find((h) => h.algo === 1)?.value;
            const mod = inventory.find(
              (m) => !m.projectId && sha1 && m.sha1 === sha1,
            );
            if (mod)
              Object.assign(mod, {
                source: "curseforge",
                projectId: String(file.modId),
                versionId: String(file.id),
                version: file.displayName,
                date: file.fileDate,
              });
          }
        }
      }
    } catch (e) {
      if (e.code !== "ENOENT") warnings.push("CurseForge: " + e.message);
    }
  }
  return warnings;
}
