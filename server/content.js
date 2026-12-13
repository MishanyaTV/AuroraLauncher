import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { json, download } from "./engine.js";
import { verifyHash } from "./utils.js";
const API = "https://api.modrinth.com/v2";
const folders = { resourcepack: "resourcepacks", shader: "shaderpacks" };
const enc = (x) => encodeURIComponent(String(x));
function kind(type) {
  if (!Object.hasOwn(folders, type))
    throw new Error("Выберите ресурспаки или шейдеры.");
  return folders[type];
}
function renderer(type, value) {
  if (type === "shader" && !["iris", "optifine", "canvas"].includes(value))
    throw new Error("Выберите Iris, OptiFine/Oculus или Canvas.");
}
function compatible(v, instance, type, loader) {
  return (
    v.game_versions?.includes(instance.minecraft) &&
    (type !== "shader" || v.loaders?.includes(loader))
  );
}
async function directory(root, type) {
  const folder = path.join(root, kind(type));
  await fs.mkdir(folder, { recursive: true });
  if (!(await fs.lstat(folder)).isDirectory())
    throw new Error("Папка контента не должна быть символической ссылкой.");
  return folder;
}
function filename(value) {
  if (
    typeof value !== "string" ||
    value.length > 200 ||
    /[\\/:\x00-\x1f<>"|?*]/.test(value) ||
    !value.toLowerCase().endsWith(".zip") ||
    value.startsWith(".")
  )
    throw new Error("Небезопасное имя ZIP-файла.");
  return value;
}
export function createContentManager({
  request = json,
  fetchFile = download,
} = {}) {
  async function catalog(
    instance,
    { type = "resourcepack", q = "", offset = 0, loader = "iris" } = {},
  ) {
    kind(type);
    renderer(type, loader);
    const facets = [
      [`project_type:${type}`],
      [`versions:${instance.minecraft}`],
    ];
    if (type === "shader") facets.push([`categories:${loader}`]);
    const data = await request(
      API +
        "/search?" +
        new URLSearchParams({
          query: String(q).slice(0, 100),
          offset: String(Math.max(0, Math.floor(Number(offset) || 0))),
          limit: "20",
          index: "downloads",
          facets: JSON.stringify(facets),
        }),
    );
    return {
      total: data.total_hits,
      hits: data.hits.map((p) => ({
        id: p.project_id,
        name: p.title,
        description: p.description,
        author: p.author,
        icon: p.icon_url,
        downloads: p.downloads,
      })),
    };
  }
  async function project(projectId, type) {
    const p = await request(API + "/project/" + enc(projectId));
    if (p.project_type !== type)
      throw new Error(
        "Тип проекта Modrinth не соответствует выбранному разделу.",
      );
    return p;
  }
  async function versions(
    instance,
    { type = "resourcepack", projectId, loader = "iris" },
  ) {
    kind(type);
    renderer(type, loader);
    await project(projectId, type);
    const params = new URLSearchParams({
      game_versions: JSON.stringify([instance.minecraft]),
    });
    if (type === "shader") params.set("loaders", JSON.stringify([loader]));
    return (
      await request(API + "/project/" + enc(projectId) + "/version?" + params)
    )
      .filter((v) => compatible(v, instance, type, loader))
      .map((v) => ({
        id: v.id,
        name: v.version_number || v.name,
        release: v.version_type === "release",
      }));
  }
  async function list(root, { type = "resourcepack" } = {}) {
    const folder = await directory(root, type);
    return (await fs.readdir(folder, { withFileTypes: true }))
      .filter((f) => f.isFile() && f.name.toLowerCase().endsWith(".zip"))
      .map((f) => ({ filename: f.name }));
  }
  async function install(
    root,
    instance,
    { type = "resourcepack", projectId, versionId, loader = "iris" },
  ) {
    kind(type);
    renderer(type, loader);
    if (!projectId || !versionId) throw new Error("Выберите проект и версию.");
    const folder = await directory(root, type),
      planned = new Map(),
      visited = new Set();
    async function resolve(pid, vid) {
      const p = await project(pid, type);
      const v = await request(API + "/version/" + enc(vid));
      if (v.project_id !== p.id || !compatible(v, instance, type, loader))
        throw new Error(
          "Версия несовместима с Minecraft или выбранным обработчиком шейдеров.",
        );
      if (visited.has(v.id)) return;
      visited.add(v.id);
      if (visited.size > 100) throw new Error("Слишком много зависимостей.");
      for (const dep of (v.dependencies || []).filter(
        (d) => d.dependency_type === "required",
      )) {
        let dv = dep.version_id
          ? await request(API + "/version/" + enc(dep.version_id))
          : null;
        const dp = dep.project_id || dv?.project_id;
        if (!dp) throw new Error("Зависимость не содержит проекта Modrinth.");
        const meta = await request(API + "/project/" + enc(dp));
        if (meta.project_type !== type)
          throw new Error(
            `Сначала установите обязательную зависимость «${meta.title}» (${meta.project_type}) через соответствующий раздел.`,
          );
        if (!dv) {
          const vs = await versions(instance, { type, projectId: dp, loader });
          const next = vs.find((x) => x.release) || vs[0];
          if (!next)
            throw new Error("Нет совместимой версии зависимости " + meta.title);
          dv = { id: next.id };
        }
        await resolve(dp, dv.id);
      }
      const f = v.files?.find((f) => f.primary) || v.files?.[0];
      if (!f || (!f.hashes?.sha512 && !f.hashes?.sha1))
        throw new Error("Версия не содержит файла с контрольной суммой.");
      const name = filename(f.filename);
      if (planned.has(name) && planned.get(name).versionId !== v.id)
        throw new Error("Зависимости содержат конфликтующие имена файлов.");
      planned.set(name, {
        filename: name,
        versionId: v.id,
        name: p.title,
        url: f.url,
        hashes: f.hashes,
      });
    }
    await resolve(projectId, versionId);
    const staging = await fs.mkdtemp(path.join(root, ".content-stage-")),
      created = [];
    try {
      for (const item of planned.values()) {
        const target = path.join(folder, item.filename);
        try {
          const stat = await fs.lstat(target);
          if (!stat.isFile()) throw new Error("Файл назначения занят.");
          verifyHash(await fs.readFile(target), item.hashes);
          item.existing = true;
          continue;
        } catch (e) {
          if (e.code !== "ENOENT")
            throw new Error(
              `Файл ${item.filename} уже существует с другим содержимым. Переименуйте его перед установкой.`,
            );
        }
        await fetchFile(
          item.url,
          path.join(staging, item.filename),
          item.hashes,
        );
        verifyHash(
          await fs.readFile(path.join(staging, item.filename)),
          item.hashes,
        );
      }
      // Exclusive creation preserves any file added externally during downloading.
      for (const item of planned.values())
        if (!item.existing) {
          const target = path.join(folder, item.filename);
          await fs.copyFile(
            path.join(staging, item.filename),
            target,
            fs.constants.COPYFILE_EXCL,
          );
          created.push(target);
        }
      return {
        installed: [...planned.values()]
          .filter((i) => !i.existing)
          .map(({ filename, name }) => ({ filename, name })),
        alreadyInstalled: created.length === 0,
      };
    } catch (e) {
      for (const file of created) await fs.rm(file, { force: true });
      throw e;
    } finally {
      await fs.rm(staging, { recursive: true, force: true });
    }
  }
  return { catalog, versions, list, install };
}
