import { createContentManager } from "./content.js";
import { createModrinthSync } from "./modrinth-sync.js";
import { createModManager } from "./mods.js";
import {
  modCatalog,
  createProvider,
  publicVersion,
  compatible,
} from "./mod-providers.js";
import { modLoaderVersions } from "./mod-loaders.js";
import { createLoginFlow } from "./auth.js";
import { javaExecutable } from "./java.js";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  ROOT,
  instanceDir,
  serverDir,
  json,
  installPack,
  syncServers,
  prepareClient,
  prepareServer,
  launchClient,
  offlineAuth,
} from "./engine.js";
import { validAddress } from "./utils.js";
const app = express();
let PORT = Number(process.env.PORT ?? 4174);
await fs.mkdir(ROOT, { recursive: true });
let state;
try {
  state = JSON.parse(await fs.readFile(path.join(ROOT, "state.json"), "utf8"));
} catch (e) {
  if (e.code !== "ENOENT") throw e;
  state = {
    instances: [],
    servers: [],
    settings: {
      memory: 4096,
      javaPath: "java",
      username: "AuroraPlayer",
      autoServers: true,
      globalServers: [],
      curseforgeKey: "",
    },
  };
}
const jobs = [];
const processes = new Map();
const launching = new Set();
const busyServers = new Set();
const busyMods = new Set();
const modManager = createModManager();
const contentManager = createContentManager();
const modrinthSync = createModrinthSync();
const logs = new Map();
let account = null,
  accountSession = null;
let writeQueue = Promise.resolve();
function save() {
  const snapshot = JSON.stringify(state, null, 2);
  writeQueue = writeQueue
    .catch(() => {})
    .then(async () => {
      const temp = path.join(ROOT, "state.json.tmp");
      await fs.writeFile(temp, snapshot, { mode: 0o600 });
      await fs.rename(temp, path.join(ROOT, "state.json"));
    });
  return writeQueue;
}
function log(id, message) {
  const arr = logs.get(id) || [];
  arr.push(
    ...String(message)
      .split("\n")
      .filter(Boolean)
      .map((text) => ({
        time: new Date().toISOString(),
        text: text.slice(0, 4000),
      })),
  );
  logs.set(id, arr.slice(-500));
}
const getInstance = (id) => {
  const i = state.instances.find((i) => i.id === id);
  if (!i) throw new Error("Сборка не найдена");
  return i;
};
const getServer = (id) => {
  const s = state.servers.find((s) => s.id === id);
  if (!s) throw new Error("Сервер не найден");
  return s;
};
const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (
    origin &&
    ![
      `http://127.0.0.1:${PORT}`,
      "http://127.0.0.1:5173",
      "http://localhost:5173",
    ].includes(origin)
  )
    return res
      .status(403)
      .json({ error: "Доступ разрешен только из AuroraLauncher" });
  if (
    !["127.0.0.1", "localhost"].includes((req.headers.host || "").split(":")[0])
  )
    return res.sendStatus(403);
  next();
});
app.use(express.json({ limit: "1mb" }));
app.get("/api/health", (req, res) => res.json({ ok: true }));
app.get("/api/state", (req, res) =>
  res.json({
    ...state,
    settings: {
      ...state.settings,
      curseforgeKey: undefined,
      hasCurseforgeKey: !!state.settings.curseforgeKey,
    },
    instances: state.instances.map((i) => ({
      ...i,
      running: processes.has(i.id),
      launching: launching.has(i.id),
      modifyingMods: busyMods.has(i.id),
    })),
    servers: state.servers.map((s) => ({
      ...s,
      status: busyServers.has(s.id)
        ? "preparing"
        : processes.has(s.id)
          ? "running"
          : "stopped",
    })),
    jobs,
    account: account ? { name: account.name } : null,
    capabilities: { microsoftLogin: !!process.versions.electron },
  }),
);
app.get(
  "/api/catalog",
  wrap(async (req, res) => {
    const q = String(req.query.q || "").slice(0, 100);
    const source = req.query.source || "modrinth";
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const game = req.query.game;
    const loader = req.query.loader;
    if (source === "modrinth") {
      const facets = [["project_type:modpack"]];
      if (game) facets.push([`versions:${game}`]);
      if (loader) facets.push([`categories:${loader}`]);
      const params = new URLSearchParams({
        query: q,
        facets: JSON.stringify(facets),
        limit: "24",
        offset: String(offset),
        index: req.query.sort === "newest" ? "newest" : "downloads",
      });
      const d = await json("https://api.modrinth.com/v2/search?" + params);
      res.json({
        total: d.total_hits,
        hits: d.hits.map((p) => ({
          id: p.project_id,
          name: p.title,
          description: p.description,
          icon: p.icon_url,
          image: p.featured_gallery || p.gallery?.[0],
          author: p.author,
          downloads: p.downloads,
          categories: p.categories,
          source,
          slug: p.slug,
        })),
      });
    } else if (source === "curseforge") {
      if (!state.settings.curseforgeKey)
        return res.status(400).json({
          error:
            "Добавьте API-ключ CurseForge в настройках, чтобы открыть каталог.",
          code: "CF_KEY_REQUIRED",
        });
      const params = new URLSearchParams({
        gameId: "432",
        classId: "4471",
        searchFilter: q,
        pageSize: "24",
        index: String(offset),
        sortField: req.query.sort === "newest" ? "3" : "6",
        sortOrder: "desc",
      });
      if (game) params.set("gameVersion", game);
      if (loader)
        params.set(
          "modLoaderType",
          { forge: "1", fabric: "4", quilt: "5", neoforge: "6" }[loader] || "0",
        );
      const d = await json(
        "https://api.curseforge.com/v1/mods/search?" + params,
        state.settings.curseforgeKey,
      );
      res.json({
        total: d.pagination.totalCount,
        hits: d.data.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.summary,
          icon: p.logo?.url,
          image: p.screenshots?.[0]?.url,
          author: p.authors?.[0]?.name,
          downloads: p.downloadCount,
          categories: p.categories?.map((c) => c.name),
          source,
        })),
      });
    } else res.sendStatus(400);
  }),
);
app.get(
  "/api/versions/:source/:id",
  wrap(async (req, res) => {
    const id = encodeURIComponent(req.params.id);
    if (req.params.source === "modrinth") {
      const versions = await json(
        `https://api.modrinth.com/v2/project/${id}/version`,
      );
      res.json(
        versions
          .filter((v) => v.files.some((f) => f.filename.endsWith(".mrpack")))
          .map((v) => ({
            id: v.id,
            name: v.name,
            game: v.game_versions.join(", "),
            loaders: v.loaders.join(", "),
            date: v.date_published,
          })),
      );
    } else {
      if (!state.settings.curseforgeKey)
        throw new Error("Укажите API-ключ CurseForge");
      const d = await json(
        `https://api.curseforge.com/v1/mods/${id}/files?pageSize=50`,
        state.settings.curseforgeKey,
      );
      res.json(
        d.data
          .filter((v) => !v.isServerPack)
          .map((v) => ({
            id: v.id,
            name: v.displayName,
            game: v.gameVersions?.join(", "),
            date: v.fileDate,
          })),
      );
    }
  }),
);
app.post(
  "/api/install",
  wrap(async (req, res) => {
    const { project, versionId, name } = req.body;
    if (
      !project ||
      !["modrinth", "curseforge"].includes(project.source) ||
      !versionId
    )
      throw new Error("Выберите проект и версию");
    const id = crypto.randomUUID();
    const job = {
      id,
      name: name || project.name,
      progress: 0,
      status: "downloading",
      detail: "Загрузка манифеста…",
    };
    jobs.unshift(job);
    res.json(job);
    (async () => {
      try {
        const version =
          project.source === "modrinth"
            ? await json(
                `https://api.modrinth.com/v2/version/${encodeURIComponent(versionId)}`,
              )
            : (
                await json(
                  `https://api.curseforge.com/v1/mods/${encodeURIComponent(project.id)}/files/${encodeURIComponent(versionId)}`,
                  state.settings.curseforgeKey,
                )
              ).data;
        const info = await installPack(
          project,
          version,
          instanceDir(id),
          state.settings.curseforgeKey,
          (done, total, file) => {
            job.progress = Math.round((done / Math.max(1, total)) * 95);
            job.detail = file;
          },
        );
        if (state.settings.autoServers)
          await syncServers(instanceDir(id), state.settings.globalServers);
        state.instances.push({
          id,
          name: job.name,
          ...info,
          icon: project.icon,
          image: project.image,
          source: project.source,
          projectId: project.id,
          versionId,
          installedAt: new Date().toISOString(),
          playTime: 0,
        });
        await save();
        job.status = "complete";
        job.progress = 100;
        job.detail = "Сборка готова к запуску";
      } catch (e) {
        job.status = "error";
        job.detail = e.message;
        await fs
          .rm(instanceDir(id), { recursive: true, force: true })
          .catch(() => {});
      }
    })();
  }),
);
app.get(
  "/api/loaders",
  wrap(async (req, res) => {
    const { minecraft, loader } = req.query;
    if (typeof minecraft !== "string" || !/^\d+\.\d+(\.\d+)?$/.test(minecraft))
      throw new Error("Укажите версию Minecraft.");
    res.json(await modLoaderVersions({ minecraft }, loader));
  }),
);
app.post(
  "/api/instances",
  wrap(async (req, res) => {
    const name = String(req.body.name || "")
      .trim()
      .slice(0, 80);
    const minecraft = String(req.body.minecraft || "");
    if (!name || !/^\d+\.\d+(\.\d+)?$/.test(minecraft))
      throw new Error("Укажите название и версию Minecraft");
    const manifest = await json(
      "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
    );
    if (!manifest.versions.some((v) => v.id === minecraft))
      throw new Error("Такой версии Minecraft нет");
    const loader = req.body.loader || "Vanilla";
    if (!["Vanilla", "Fabric", "Forge", "NeoForge", "Quilt"].includes(loader))
      throw new Error("Неизвестный загрузчик модов.");
    let loaderVersion = null;
    if (loader !== "Vanilla") {
      const available = await modLoaderVersions({ minecraft }, loader);
      loaderVersion =
        req.body.loaderVersion ||
        (available.find((v) => v.stable) || available[0])?.version;
      if (!loaderVersion || !available.some((v) => v.version === loaderVersion))
        throw new Error(
          "Версия загрузчика недоступна для этой версии Minecraft.",
        );
    }
    const i = {
      id: crypto.randomUUID(),
      name,
      minecraft,
      loader,
      loaderVersion,
      modCount: 0,
      source: "local",
      installedAt: new Date().toISOString(),
      playTime: 0,
    };
    await fs.mkdir(instanceDir(i.id), { recursive: true });
    if (state.settings.autoServers)
      await syncServers(instanceDir(i.id), state.settings.globalServers);
    state.instances.push(i);
    await save();
    res.json(i);
  }),
);
app.delete(
  "/api/instances/:id",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    if (processes.has(i.id) || launching.has(i.id) || busyMods.has(i.id))
      throw new Error("Сначала завершите игру");
    if (state.servers.some((s) => s.instanceId === i.id))
      throw new Error("Сначала удалите связанные серверы");
    await fs.rm(instanceDir(i.id), { recursive: true, force: true });
    state.instances = state.instances.filter((x) => x.id !== i.id);
    await save();
    res.json({ ok: true });
  }),
);
app.post(
  "/api/instances/:id/launch",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    if (busyMods.has(i.id))
      throw new Error("Дождитесь завершения изменения модов.");
    if (processes.has(i.id) || launching.has(i.id))
      throw new Error("Эта сборка уже запускается");
    launching.add(i.id);
    res.json({ ok: true });
    try {
      const snapshot = await modManager.list(instanceDir(i.id));
      if (await reconcileModProfile(i, snapshot.index)) await save();
      if (state.settings.autoServers)
        await syncServers(instanceDir(i.id), state.settings.globalServers);
      const options = await prepareClient(i, state.settings, (m) =>
        log(i.id, m),
      );
      const start = Date.now();
      if (accountSession && !accountSession.validate()) {
        await accountSession.refresh();
        account = accountSession.mclc();
      }
      const auth =
        account || offlineAuth(state.settings.username || "AuroraPlayer");
      const child = await launchClient({
        ...options,
        gameProfile: { name: auth.name, id: auth.uuid },
        accessToken: auth.access_token,
        userType: account ? "mojang" : "legacy",
      });
      child.stdout?.on("data", (d) => log(i.id, d));
      child.stderr?.on("data", (d) => log(i.id, d));
      child.on("error", (e) => {
        log(i.id, "Ошибка: " + e.message);
        processes.delete(i.id);
      });
      if (!child || !child.pid)
        throw new Error("Minecraft не запущен. Подробности в журнале.");
      processes.set(i.id, child);
      log(i.id, "Minecraft запущен");
      child.on("close", async () => {
        processes.delete(i.id);
        i.playTime += Math.round((Date.now() - start) / 60000);
        i.lastPlayed = new Date().toISOString();
        await save();
      });
    } catch (e) {
      log(i.id, "Ошибка запуска: " + e.message);
    } finally {
      launching.delete(i.id);
    }
  }),
);
async function reconcileModProfile(instance, index) {
  const profile = index.profile;
  if (!profile) return false;
  if (
    profile.minecraft !== instance.minecraft ||
    !["Vanilla", "Fabric", "Forge", "NeoForge", "Quilt"].includes(
      profile.loader,
    )
  )
    throw new Error("Профиль синхронизации не соответствует этой сборке.");
  const fields = [
    "loader",
    "loaderVersion",
    "source",
    "projectId",
    "versionId",
  ];
  const changed = fields.some(
    (k) => (instance[k] ?? null) !== (profile[k] ?? null),
  );
  if (
    instance.loader !== profile.loader ||
    instance.loaderVersion !== profile.loaderVersion
  )
    await fs.rm(path.join(instanceDir(instance.id), ".runtime-ready.json"), {
      force: true,
    });
  for (const field of fields) instance[field] = profile[field];
  return changed;
}
const lockMods = async (instance, task) => {
  if (processes.has(instance.id) || launching.has(instance.id))
    throw new Error("Закройте Minecraft перед изменением модов.");
  if (busyMods.has(instance.id))
    throw new Error("Дождитесь завершения другой операции с модами.");
  if (
    state.servers.some(
      (s) => s.instanceId === instance.id && busyServers.has(s.id),
    )
  )
    throw new Error("Дождитесь создания сервера из этой сборки.");
  busyMods.add(instance.id);
  try {
    const result = await task();
    const { mods, index } = await modManager.list(instanceDir(instance.id));
    await reconcileModProfile(instance, index);
    instance.modCount = mods.length;
    await save();
    return result;
  } finally {
    busyMods.delete(instance.id);
  }
};
app.get(
  "/api/instances/:id/mods",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    if (busyMods.has(i.id))
      return res
        .status(409)
        .json({ error: "Дождитесь завершения операции с модами." });
    const { mods, index } = await modManager.list(instanceDir(i.id));
    const profileChanged = await reconcileModProfile(i, index);
    if (i.modCount !== mods.length || profileChanged) {
      i.modCount = mods.length;
      await save();
    }
    res.json({
      instance: i,
      mods,
      canRestore: !!index.lastBackup,
      busy: busyMods.has(i.id),
      running: processes.has(i.id) || launching.has(i.id),
    });
  }),
);
app.post(
  "/api/instances/:id/mods/sync/recognize",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    res.json(
      await lockMods(i, () => modrinthSync.recognize(instanceDir(i.id))),
    );
  }),
);
app.get(
  "/api/instances/:id/mods/sync/pack",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    if (busyMods.has(i.id))
      return res
        .status(409)
        .json({ error: "Дождитесь завершения операции с модами." });
    res.json(await modrinthSync.versions(instanceDir(i.id), i));
  }),
);
app.post(
  "/api/instances/:id/mods/sync/preview",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    if (typeof req.body.versionId !== "string")
      throw new Error("Выберите версию модпака.");
    res.json(
      await lockMods(i, () =>
        modrinthSync.preview(instanceDir(i.id), i, req.body.versionId),
      ),
    );
  }),
);
app.post(
  "/api/instances/:id/mods/sync/apply",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    if (typeof req.body.token !== "string")
      throw new Error("Сначала сравните состав модов.");
    res.json(
      await lockMods(i, () =>
        modrinthSync.apply(
          instanceDir(i.id),
          i,
          req.body.token,
          req.body.replaceLocalChanges === true,
        ),
      ),
    );
  }),
);
app.get(
  "/api/instances/:id/content/catalog",
  wrap(async (req, res) =>
    res.json(
      await contentManager.catalog(getInstance(req.params.id), req.query),
    ),
  ),
);
app.get(
  "/api/instances/:id/content/versions",
  wrap(async (req, res) =>
    res.json(
      await contentManager.versions(getInstance(req.params.id), req.query),
    ),
  ),
);
app.get(
  "/api/instances/:id/content",
  wrap(async (req, res) =>
    res.json(
      await contentManager.list(
        instanceDir(getInstance(req.params.id).id),
        req.query,
      ),
    ),
  ),
);
app.post(
  "/api/instances/:id/content/install",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    res.json(
      await lockMods(i, () =>
        contentManager.install(instanceDir(i.id), i, req.body),
      ),
    );
  }),
);
app.get(
  "/api/instances/:id/mods/catalog",
  wrap(async (req, res) =>
    res.json(
      await modCatalog(
        getInstance(req.params.id),
        req.query,
        state.settings.curseforgeKey,
      ),
    ),
  ),
);
app.get(
  "/api/instances/:id/mods/versions/:source/:project",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    const source = req.params.source;
    const provider = createProvider(i, state.settings.curseforgeKey, json, {
      relaxed: true,
    });
    await provider.project(source, req.params.project);
    res.json(
      (await provider.versions(source, req.params.project)).map((v) => ({
        ...publicVersion(v, source),
        recommended: compatible(v, source, i),
        minecraft: source === "modrinth" ? v.game_versions : v.gameVersions,
      })),
    );
  }),
);
app.post(
  "/api/instances/:id/mods/check",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    res.json(
      await lockMods(i, () =>
        modManager.check(instanceDir(i.id), i, state.settings.curseforgeKey),
      ),
    );
  }),
);
app.post(
  "/api/instances/:id/mods/install",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    const { source, projectId, versionId } = req.body;
    if (
      !["modrinth", "curseforge"].includes(source) ||
      !projectId ||
      !versionId
    )
      throw new Error("Выберите мод и его версию.");
    res.json(
      await lockMods(i, () =>
        modManager.apply(
          instanceDir(i.id),
          i,
          [{ source, projectId, versionId }],
          state.settings.curseforgeKey,
          { unchecked: true },
        ),
      ),
    );
  }),
);
app.post(
  "/api/instances/:id/mods/update",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    const files = req.body.filenames;
    if (
      !Array.isArray(files) ||
      !files.length ||
      files.length > 1000 ||
      new Set(files).size !== files.length ||
      files.some((x) => typeof x !== "string")
    )
      throw new Error("Выберите моды для обновления.");
    res.json(
      await lockMods(i, () =>
        modManager.update(
          instanceDir(i.id),
          i,
          files,
          state.settings.curseforgeKey,
        ),
      ),
    );
  }),
);
app.post(
  "/api/instances/:id/mods/import",
  express.raw({ type: "application/java-archive", limit: "256mb" }),
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    if (!Buffer.isBuffer(req.body) || !req.body.length)
      throw new Error("Выберите JAR-файл мода.");
    res.json(
      await lockMods(i, () =>
        modManager.importJar(
          instanceDir(i.id),
          i,
          String(req.query.filename || ""),
          req.body,
        ),
      ),
    );
  }),
);
app.post(
  "/api/instances/:id/mods/restore",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    res.json(await lockMods(i, () => modManager.restore(instanceDir(i.id))));
  }),
);
app.get(
  "/api/instances/:id/mods/loaders/:loader",
  wrap(async (req, res) =>
    res.json(
      await modLoaderVersions(getInstance(req.params.id), req.params.loader),
    ),
  ),
);
app.post(
  "/api/instances/:id/mods/loader",
  wrap(async (req, res) => {
    const i = getInstance(req.params.id);
    const { loader, version } = req.body;
    res.json(
      await lockMods(i, async () => {
        if (i.loader !== "Vanilla")
          throw new Error(
            "Смена загрузчика уже модифицированной сборки не поддерживается.",
          );
        if ((await modManager.list(instanceDir(i.id))).mods.length)
          throw new Error("Сначала уберите моды из Vanilla-сборки.");
        const available = await modLoaderVersions(i, loader);
        if (!available.some((v) => v.version === version))
          throw new Error(
            "Версия загрузчика недоступна для этой версии Minecraft.",
          );
        await fs.rm(path.join(instanceDir(i.id), ".runtime-ready.json"), {
          force: true,
        });
        i.loader = loader;
        i.loaderVersion = version;
        return { ok: true };
      }),
    );
  }),
);
app.post(
  "/api/folder",
  wrap(async (req, res) => {
    const { type, id } = req.body;
    const folder =
      type === "server"
        ? serverDir(getServer(id).id)
        : instanceDir(getInstance(id).id);
    await fs.access(folder);
    if (process.versions.electron) {
      const { shell } = await import("electron");
      const error = await shell.openPath(folder);
      if (error) throw new Error(error);
      res.json({ opened: true });
    } else res.json({ path: folder });
  }),
);
app.get("/api/logs/:id", (req, res) => res.json(logs.get(req.params.id) || []));
app.post(
  "/api/settings",
  wrap(async (req, res) => {
    const s = req.body;
    if (
      !Number.isInteger(Number(s.memory)) ||
      s.memory < 1024 ||
      s.memory > 65536
    )
      throw new Error("Память должна быть от 1024 до 65536 МБ");
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(s.username))
      throw new Error("Никнейм: 3–16 латинских букв, цифр или _");
    if (
      !Array.isArray(s.globalServers) ||
      s.globalServers.length > 50 ||
      s.globalServers.some((x) => !x.name?.trim() || !validAddress(x.address))
    )
      throw new Error("Проверьте названия и адреса серверов");
    const previous = state.settings;
    state.settings = {
      memory: Number(s.memory),
      javaPath: String(s.javaPath || "java"),
      username: s.username,
      autoServers: !!s.autoServers,
      globalServers: s.globalServers.map((s) => ({
        name: s.name.slice(0, 80),
        address: s.address,
      })),
      curseforgeKey:
        s.curseforgeKey === undefined
          ? previous.curseforgeKey
          : String(s.curseforgeKey),
    };
    await save();
    res.json({ ok: true });
  }),
);
app.post(
  "/api/sync-servers",
  wrap(async (req, res) => {
    if (state.instances.some((i) => processes.has(i.id) || launching.has(i.id)))
      throw new Error("Закройте запущенные сборки перед синхронизацией");
    let count = 0;
    for (const i of state.instances)
      count += await syncServers(
        instanceDir(i.id),
        state.settings.globalServers,
      );
    res.json({ count });
  }),
);
app.post(
  "/api/servers",
  wrap(async (req, res) => {
    const i = getInstance(req.body.instanceId);
    if (busyMods.has(i.id))
      throw new Error("Дождитесь завершения изменения модов в сборке.");
    if (!req.body.eula)
      throw new Error("Для создания сервера нужно принять EULA Minecraft");
    const port = Number(req.body.port);
    const maxPlayers = Number(req.body.maxPlayers || 20);
    const memory = Number(req.body.memory || 4096);
    if (!Number.isInteger(port) || port < 1024 || port > 65535)
      throw new Error("Порт должен быть от 1024 до 65535");
    if (state.servers.some((s) => s.port === port))
      throw new Error("Этот порт уже используется другим сервером");
    if (
      !Number.isInteger(maxPlayers) ||
      maxPlayers < 1 ||
      maxPlayers > 100 ||
      !Number.isInteger(memory) ||
      memory < 1024 ||
      memory > 65536
    )
      throw new Error("Проверьте память и число игроков");
    const s = {
      id: crypto.randomUUID(),
      instanceId: i.id,
      name: String(req.body.name || i.name + " · сервер").slice(0, 80),
      port,
      maxPlayers,
      memory,
      difficulty: ["peaceful", "easy", "normal", "hard"].includes(
        req.body.difficulty,
      )
        ? req.body.difficulty
        : "normal",
      createdAt: new Date().toISOString(),
      prepared: false,
    };
    state.servers.push(s);
    busyServers.add(s.id);
    try {
      await save();
    } catch (e) {
      busyServers.delete(s.id);
      state.servers = state.servers.filter((x) => x.id !== s.id);
      throw e;
    }
    res.json(s);
    try {
      log(s.id, "Подготовка отдельного сервера…");
      const snapshot = await modManager.list(instanceDir(i.id));
      if (await reconcileModProfile(i, snapshot.index)) await save();
      s.args = await prepareServer(i, s, state.settings, (m) => log(s.id, m));
      s.prepared = true;
      await save();
      log(s.id, "Сервер готов. Нажмите «Запустить».");
    } catch (e) {
      log(s.id, "Ошибка: " + e.message);
      s.error = e.message;
      await save();
    } finally {
      busyServers.delete(s.id);
    }
  }),
);
app.post(
  "/api/servers/:id/start",
  wrap(async (req, res) => {
    const s = getServer(req.params.id);
    if (processes.has(s.id) || busyServers.has(s.id))
      throw new Error("Сервер уже работает или подготавливается");
    if (!s.prepared) throw new Error(s.error || "Сервер еще не подготовлен");
    const child = spawn(
      javaExecutable(state.settings.javaPath),
      [`-Xms1G`, `-Xmx${s.memory}M`, ...s.args],
      { cwd: serverDir(s.id), windowsHide: true },
    );
    processes.set(s.id, child);
    child.stdout.on("data", (d) => log(s.id, d));
    child.stderr.on("data", (d) => log(s.id, d));
    child.on("error", (e) => {
      log(s.id, "Ошибка Java: " + e.message);
      processes.delete(s.id);
    });
    child.on("close", (code) => {
      processes.delete(s.id);
      log(s.id, `Сервер остановлен · код ${code}`);
    });
    res.json({ ok: true });
  }),
);
app.post(
  "/api/servers/:id/stop",
  wrap(async (req, res) => {
    const s = getServer(req.params.id);
    const p = processes.get(s.id);
    if (!p) throw new Error("Сервер не запущен");
    p.stdin.write("stop\n");
    res.json({ ok: true });
  }),
);
app.post(
  "/api/servers/:id/command",
  wrap(async (req, res) => {
    const s = getServer(req.params.id);
    const p = processes.get(s.id);
    if (!p) throw new Error("Сервер не запущен");
    const cmd = String(req.body.command || "").trim();
    if (!cmd || cmd.length > 500 || /[\r\n]/.test(cmd))
      throw new Error("Введите одну команду");
    p.stdin.write(cmd.replace(/^\//, "") + "\n");
    res.json({ ok: true });
  }),
);
app.delete(
  "/api/servers/:id",
  wrap(async (req, res) => {
    const s = getServer(req.params.id);
    if (processes.has(s.id) || busyServers.has(s.id))
      throw new Error("Сначала остановите сервер");
    await fs.rm(serverDir(s.id), { recursive: true, force: true });
    state.servers = state.servers.filter((x) => x.id !== s.id);
    await save();
    res.json({ ok: true });
  }),
);
const login = createLoginFlow(async () => {
  const [{ Auth }, { BrowserWindow }] = await Promise.all([
    import("msmc"),
    import("electron"),
  ]);
  const parent = BrowserWindow.getAllWindows().find(
    (w) =>
      !w.isDestroyed() &&
      w.webContents.getURL().startsWith("http://127.0.0.1:"),
  );
  const manager = new Auth("select_account");
  const xbox = await manager.launch("electron", {
    width: 520,
    height: 700,
    resizable: false,
    title: "Вход Microsoft — AuroraLauncher",
    ...(parent ? { parent, modal: true } : {}),
    show: true,
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  const mc = await xbox.getMinecraft();
  if (mc.isDemo())
    throw new Error("В аккаунте не найдена лицензия Minecraft Java Edition");
  accountSession = mc;
  account = mc.mclc();
  return { name: account.name };
});
app.post(
  "/api/auth/login",
  wrap(async (req, res) => {
    if (!process.versions.electron)
      return res.status(400).json({
        code: "DESKTOP_REQUIRED",
        error:
          "Для входа Microsoft откройте приложение AuroraLauncher из Finder.",
      });
    res.json(await login());
  }),
);
app.post(
  "/api/profile/local",
  wrap(async (req, res) => {
    const username = String(req.body.username || "").trim();
    if (!/^[a-zA-Z0-9_]{3,16}$/.test(username))
      throw new Error("Никнейм: от 3 до 16 латинских букв, цифр или знаков _.");
    const previous = state.settings.username;
    state.settings.username = username;
    try {
      await save();
    } catch (e) {
      state.settings.username = previous;
      throw e;
    }
    account = null;
    accountSession = null;
    res.json({ name: username });
  }),
);
app.post("/api/auth/logout", (req, res) => {
  account = null;
  accountSession = null;
  res.json({ ok: true });
});
app.get(
  "/api/java",
  wrap(async (req, res) => {
    const child = spawn(javaExecutable(state.settings.javaPath), ["-version"]);
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("error", () =>
      res.json({
        ok: false,
        version: "Java не найдена. Укажите путь в настройках.",
      }),
    );
    child.on("close", (code) => {
      if (!res.headersSent) res.json({ ok: code === 0, version: out.trim() });
    });
  }),
);
const dist = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../dist",
);
app.use(express.static(dist));
app.get("/{*path}", (req, res) => res.sendFile(path.join(dist, "index.html")));
app.use((err, req, res, next) => {
  const message =
    typeof err === "string"
      ? err
      : err?.message || "Не удалось выполнить запрос";
  console.error(message);
  if (!res.headersSent)
    res
      .status(400)
      .json({ error: message, ...(err?.code ? { code: err.code } : {}) });
});
export const httpServer = app.listen(PORT, "127.0.0.1", (err) => {
  if (err)
    return console.error("Не удалось запустить Aurora API: " + err.message);
  PORT = httpServer.address().port;
  console.log(`Aurora API: http://127.0.0.1:${PORT}`);
});
export function isBusyForUpdate() {
  return (
    processes.size > 0 ||
    launching.size > 0 ||
    busyServers.size > 0 ||
    busyMods.size > 0 ||
    jobs.some((j) => j.status === "downloading")
  );
}
let shuttingDown;
export function shutdown() {
  if (shuttingDown) return shuttingDown;
  shuttingDown = (async () => {
    const waits = [];
    for (const [id, p] of processes)
      if (state.servers.some((s) => s.id === id)) {
        waits.push(
          new Promise((resolve) => {
            const timeout = setTimeout(() => {
              p.kill();
              resolve();
            }, 10000);
            p.once("close", () => {
              clearTimeout(timeout);
              resolve();
            });
            try {
              p.stdin?.write("stop\n");
            } catch {
              p.kill();
            }
          }),
        );
      }
    await Promise.all(waits);
    account = null;
    accountSession = null;
    await save();
    httpServer.close();
    httpServer.closeAllConnections();
  })();
  return shuttingDown;
}
process.on("SIGINT", async () => {
  await shutdown();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  await shutdown();
  process.exit(0);
});
