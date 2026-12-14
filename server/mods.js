import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { download, json } from "./engine.js";
import {
  readModIndex,
  writeModIndex,
  modFilename,
  indexPath,
} from "./mod-storage.js";
import { inspectJar, hashes, validateDependencies } from "./mod-inspect.js";
import {
  createProvider,
  identifyMods,
  publicVersion,
  versionDate,
} from "./mod-providers.js";
const parsedCache = new Map();
const activeCommits = new Set();
const recoveryTasks = new Map();
const stored = (mod) =>
  Object.fromEntries(
    [
      "filename",
      "name",
      "version",
      "description",
      "author",
      "source",
      "projectId",
      "versionId",
      "date",
      "icon",
      "env",
      "sha1",
      "sha512",
      "dependencies",
      "alternateSources",
    ]
      .filter((k) => mod[k] !== undefined)
      .map((k) => [k, mod[k]]),
  );
export async function listMods(root) {
  await recoverPending(root);
  const index = await readModIndex(root);
  const folder = path.join(root, "mods");
  const names = await fs.readdir(folder).catch((e) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  const mods = [];
  for (const filename of names.filter((n) =>
    n.toLowerCase().endsWith(".jar"),
  )) {
    const file = path.join(folder, filename);
    const stat = await fs.lstat(file);
    if (!stat.isFile()) {
      mods.push({
        filename,
        name: filename,
        version: "",
        source: "local",
        size: stat.size,
        error: "Этот файл не является обычным JAR-файлом.",
        records: [],
      });
      continue;
    }
    const key = file + ":" + stat.size + ":" + stat.mtimeMs;
    let parsed = parsedCache.get(key);
    if (!parsed) {
      const data = await fs.readFile(file);
      let metadata;
      try {
        metadata = inspectJar(data, filename);
      } catch (e) {
        metadata = {
          name: filename.replace(/\.jar$/i, ""),
          version: "",
          records: [],
          modIds: [],
          error: "Не удалось прочитать метаданные JAR: " + e.message,
        };
      }
      parsed = { ...metadata, ...hashes(data) };
      if (parsedCache.size > 2500) parsedCache.clear();
      parsedCache.set(key, parsed);
    }
    const tracked = index.files.find(
      (m) =>
        m.filename === filename &&
        (m.sha512
          ? m.sha512 === parsed.sha512
          : m.sha1 && m.sha1 === parsed.sha1),
    );
    mods.push({
      ...parsed,
      source: "local",
      ...tracked,
      filename,
      size: stat.size,
    });
  }
  return {
    mods: mods.sort((a, b) => a.name.localeCompare(b.name, "ru")),
    index,
  };
}
const exists = async (file) => {
  try {
    await fs.lstat(file);
    return true;
  } catch (e) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
};
async function readDigest(file) {
  return hashes(await fs.readFile(file));
}
async function recoverPending(root) {
  if (activeCommits.has(root)) return;
  if (recoveryTasks.has(root)) return recoveryTasks.get(root);
  const task = (async () => {
    const pendingFile = path.join(root, ".aurora-mods", "pending.json");
    let pending;
    try {
      pending = JSON.parse(await fs.readFile(pendingFile, "utf8"));
    } catch (e) {
      if (e.code === "ENOENT") return;
      throw e;
    }
    if (!/^[\w-]+$/.test(pending.backup))
      throw new Error("Недопустимый путь незавершенного изменения модов.");
    const backup = path.join(root, ".aurora-mods", "backups", pending.backup);
    const transaction = JSON.parse(
      await fs.readFile(path.join(backup, "transaction.json"), "utf8"),
    );
    const index = await readModIndex(root);
    const folder = path.join(root, "mods");
    if (index.lastBackup === pending.backup) {
      await fs.rm(pendingFile, { force: true });
      return;
    }
    // Validate all paths and hashes before restoring any interrupted transaction.
    for (const change of transaction.changes) {
      modFilename(change.filename);
      const target = path.join(folder, change.filename);
      if (await exists(target)) {
        const stat = await fs.lstat(target);
        const sha = stat.isFile() ? (await readDigest(target)).sha512 : null;
        if (!sha || (sha !== change.after && sha !== change.beforeSha512))
          throw new Error(
            "Незавершенное обновление модов: файлы менялись вручную. Резервная копия сохранена, автоматическое восстановление остановлено.",
          );
      }
      if (change.before) {
        const saved = path.join(backup, "files", change.filename);
        if (await exists(saved)) {
          if ((await readDigest(saved)).sha512 !== change.beforeSha512)
            throw new Error(
              "Резервная копия незавершенного обновления повреждена.",
            );
        } else if (
          !(await exists(target)) ||
          (await readDigest(target)).sha512 !== change.beforeSha512
        )
          throw new Error(
            "Не найдена резервная копия незавершенного обновления.",
          );
      }
    }
    for (const change of transaction.changes) {
      const target = path.join(folder, change.filename);
      const saved = path.join(backup, "files", change.filename);
      if (change.before && (await exists(saved)))
        await fs.copyFile(saved, target);
      else if (!change.before) await fs.rm(target, { force: true });
    }
    await writeModIndex(root, transaction.beforeIndex);
    await fs.rm(pendingFile, { force: true });
  })();
  recoveryTasks.set(root, task);
  try {
    return await task;
  } finally {
    recoveryTasks.delete(root);
  }
}
export async function atomicApply(
  root,
  current,
  index,
  staged,
  remove,
  metadata = {},
) {
  const folder = path.join(root, "mods");
  await fs.mkdir(folder, { recursive: true });
  const removal = new Set(remove);
  const changed = new Set([...remove, ...staged.map((m) => m.filename)]);
  const byName = new Map(current.map((m) => [m.filename, m]));
  for (const filename of changed) {
    modFilename(filename);
    const file = path.join(folder, filename);
    const original = byName.get(filename);
    if (original) {
      const stat = await fs.lstat(file);
      if (!stat.isFile() || (await readDigest(file)).sha512 !== original.sha512)
        throw new Error(
          "Файлы сборки изменились. Обновите список модов и повторите.",
        );
    } else if (await exists(file))
      throw new Error(
        `Файл ${filename} уже существует. Обновите список модов.`,
      );
  }
  for (const file of staged)
    if (byName.has(file.filename) && !removal.has(file.filename))
      throw new Error(
        `Файл ${file.filename} уже установлен и не может быть перезаписан.`,
      );
  const backup = path.join(
    root,
    ".aurora-mods",
    "backups",
    Date.now() + "-" + crypto.randomUUID(),
  );
  await fs.mkdir(path.join(backup, "files"), { recursive: true });
  const nextFiles = [
    ...current.filter((m) => !removal.has(m.filename)),
    ...staged,
  ].map(stored);
  const changes = [...changed].map((filename) => ({
    filename,
    before: byName.has(filename),
    beforeSha512: byName.get(filename)?.sha512 || null,
    after: staged.find((m) => m.filename === filename)?.sha512 || null,
  }));
  const { indexPatch = {}, ...recordMetadata } = metadata;
  const record = {
    createdAt: new Date().toISOString(),
    beforeIndex: index,
    changes,
    ...recordMetadata,
  };
  await fs.writeFile(
    path.join(backup, "transaction.json"),
    JSON.stringify(record, null, 2),
  );
  const moved = [],
    added = [];
  const pendingFile = path.join(root, ".aurora-mods", "pending.json");
  activeCommits.add(root);
  try {
    await fs.writeFile(
      pendingFile + ".tmp",
      JSON.stringify({ backup: path.basename(backup) }),
    );
    await fs.rename(pendingFile + ".tmp", pendingFile);
    for (const filename of changed)
      if (byName.has(filename)) {
        await fs.rename(
          path.join(folder, filename),
          path.join(backup, "files", filename),
        );
        moved.push(filename);
      }
    for (const mod of staged) {
      await fs.rename(mod.stagedPath, path.join(folder, mod.filename));
      added.push(mod.filename);
    }
    await writeModIndex(root, {
      ...index,
      ...indexPatch,
      files: nextFiles,
      customized: true,
      lastBackup: path.basename(backup),
    });
    await fs.rm(pendingFile, { force: true });
    return {
      changed: changes.length,
      installed: staged.map((m) => ({ name: m.name, filename: m.filename })),
      backup: path.basename(backup),
    };
  } catch (error) {
    for (const filename of added)
      await fs.rm(path.join(folder, filename), { force: true });
    for (const filename of moved)
      await fs.rename(
        path.join(backup, "files", filename),
        path.join(folder, filename),
      );
    await writeModIndex(root, index);
    await fs.rm(pendingFile, { force: true });
    throw error;
  } finally {
    activeCommits.delete(root);
  }
}
export function createModManager({
  request = json,
  fetchFile = download,
} = {}) {
  async function identify(root, key) {
    const result = await listMods(root);
    const warnings = await identifyMods(
      root,
      result.mods,
      result.index,
      key,
      request,
    );
    const nextIndex = { ...result.index, files: result.mods.map(stored) };
    await writeModIndex(root, nextIndex);
    return { ...result, index: nextIndex, warnings };
  }
  async function check(root, instance, key, filenames) {
    const { mods, index, warnings } = await identify(root, key);
    const provider = createProvider(instance, key, request);
    for (const mod of mods.filter(
      (m) => !filenames || filenames.includes(m.filename),
    )) {
      if (!mod.projectId) {
        mod.updateStatus = "unrecognized";
        continue;
      }
      try {
        if (mod.source === "curseforge" && !key)
          throw new Error(
            "Для обновлений этого мода нужен API-ключ CurseForge.",
          );
        const latest = await provider.best(mod.source, mod.projectId);
        if (!mod.date) {
          const current = await provider.version(
            mod.source,
            mod.projectId,
            mod.versionId,
          );
          mod.date = versionDate(current, mod.source);
        }
        if (
          latest &&
          String(latest.id) !== String(mod.versionId) &&
          Date.parse(versionDate(latest, mod.source)) > Date.parse(mod.date)
        ) {
          mod.update = publicVersion(latest, mod.source);
          mod.updateStatus = "available";
        } else mod.updateStatus = "current";
      } catch (e) {
        mod.updateStatus = "error";
        mod.updateError = e.message;
      }
    }
    await writeModIndex(root, { ...index, files: mods.map(stored) });
    return {
      mods,
      warnings,
      checkedAt: new Date().toISOString(),
      updates: mods.filter((m) => m.update).length,
    };
  }
  async function apply(
    root,
    instance,
    selections,
    key,
    { unchecked = false } = {},
  ) {
    if (instance.loader === "Vanilla")
      throw new Error("Сначала установите загрузчик модов.");
    const { mods, index } = await identify(root, key);
    const provider = createProvider(instance, key, request, {
      relaxed: unchecked,
    });
    const selected = new Map();
    async function resolve(
      source,
      projectId,
      versionId,
      rootSelection = false,
    ) {
      if (!projectId && versionId && source === "modrinth")
        projectId = (
          await request(
            "https://api.modrinth.com/v2/version/" +
              encodeURIComponent(versionId),
          )
        ).project_id;
      if (!projectId)
        throw new Error(
          "Обязательная зависимость не имеет проекта. Добавьте ее JAR-файл вручную.",
        );
      const ref = source + ":" + projectId;
      const existing = mods.filter(
        (m) => m.source === source && String(m.projectId) === String(projectId),
      );
      if (existing.length > 1)
        throw new Error(
          `В сборке несколько файлов одного мода (${existing[0].name}). Сначала устраните дубликаты.`,
        );
      const old = existing[0];
      if (selected.has(ref)) {
        if (
          !unchecked &&
          versionId &&
          selected.get(ref).versionId !== String(versionId)
        )
          throw new Error(
            "Выбранные моды требуют разные версии одной зависимости.",
          );
        return;
      }
      if (
        old &&
        !rootSelection &&
        (unchecked || !versionId || String(old.versionId) === String(versionId))
      )
        return;
      if (old && versionId && String(old.versionId) === String(versionId))
        return;
      const v = versionId
        ? await provider.version(source, projectId, versionId)
        : await provider.best(source, projectId);
      if (!v)
        throw new Error(
          `Для зависимости ${projectId} нет стабильной версии под ${instance.minecraft} / ${instance.loader}.`,
        );
      if (
        !unchecked &&
        old &&
        !rootSelection &&
        old.date &&
        Date.parse(versionDate(v, source)) < Date.parse(old.date)
      )
        throw new Error(
          `Нужна более старая версия ${old.name}. Автоматическое понижение версии остановлено.`,
        );
      const item = await provider.candidate(source, projectId, v);
      item.filename = modFilename(item.file.filename);
      item.oldFilename = old?.filename;
      item.isDependency = !rootSelection;
      item.exactDependency = !rootSelection && !!versionId;
      selected.set(ref, item);
      for (const incompatible of item.incompatible)
        if (
          !unchecked &&
          mods.some(
            (m) =>
              m.source === source &&
              ((incompatible.projectId &&
                String(m.projectId) === String(incompatible.projectId)) ||
                (incompatible.versionId &&
                  String(m.versionId) === String(incompatible.versionId))),
          )
        )
          throw new Error(
            `${item.name} несовместим с одним из установленных модов.`,
          );
      for (const dependency of item.dependencies)
        await resolve(
          dependency.source,
          dependency.projectId,
          dependency.versionId,
        );
    }
    for (const choice of selections)
      await resolve(choice.source, choice.projectId, choice.versionId, true);
    if (!selected.size) return { changed: 0, installed: [] };
    const stage = path.join(
      root,
      ".aurora-mods",
      "staging-" + crypto.randomUUID(),
    );
    await fs.mkdir(stage, { recursive: true });
    try {
      const staged = [];
      const removed = [];
      for (const item of selected.values()) {
        const dest = path.join(stage, item.filename);
        if (staged.some((m) => m.filename === item.filename))
          throw new Error("У выбранных модов совпадают имена файлов.");
        await fetchFile(item.file.url, dest, item.file.hashes);
        const data = await fs.readFile(dest);
        const parsed = inspectJar(data, item.filename);
        if (item.isDependency && !item.oldFilename) {
          const existing = mods.find(
            (m) =>
              m.sha512 === hashes(data).sha512 ||
              (parsed.modIds.length && m.modIds?.includes(parsed.modIds[0])),
          );
          if (existing) {
            if (
              !unchecked &&
              item.exactDependency &&
              existing.sha512 !== hashes(data).sha512
            )
              throw new Error(
                `Для зависимости ${item.name} нужна другая точная версия. Обновите установленный мод отдельно.`,
              );
            continue;
          }
        }
        staged.push({
          ...parsed,
          ...stored(item),
          ...hashes(data),
          records: parsed.records,
          modIds: parsed.modIds,
          filename: item.filename,
          stagedPath: dest,
        });
        if (item.oldFilename) removed.push(item.oldFilename);
      }
      const final = [
        ...mods.filter((m) => !removed.includes(m.filename)),
        ...staged,
      ];
      validateDependencies(final, instance, { requirements: !unchecked });
      return await atomicApply(root, mods, index, staged, removed, {
        kind: "install",
      });
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  }
  async function update(root, instance, filenames, key) {
    const checked = await check(root, instance, key, filenames);
    const selected = checked.mods.filter((m) => filenames.includes(m.filename));
    if (selected.length !== filenames.length || selected.some((m) => !m.update))
      throw new Error(
        "Список обновлений изменился. Проверьте обновления еще раз.",
      );
    return apply(
      root,
      instance,
      selected.map((m) => ({
        source: m.source,
        projectId: m.projectId,
        versionId: m.update.id,
      })),
      key,
    );
  }
  async function importJar(root, instance, filename, data) {
    if (instance.loader === "Vanilla")
      throw new Error("Сначала установите загрузчик модов.");
    modFilename(filename);
    const { mods, index } = await listMods(root);
    const parsed = inspectJar(data, filename);
    const item = { ...parsed, ...hashes(data), filename, source: "local" };
    if (mods.some((m) => m.filename === filename || m.sha512 === item.sha512))
      throw new Error("Этот файл мода уже есть в сборке.");
    validateDependencies([...mods, item], instance, { requirements: false });
    const stage = path.join(
      root,
      ".aurora-mods",
      "staging-" + crypto.randomUUID(),
    );
    await fs.mkdir(stage, { recursive: true });
    try {
      item.stagedPath = path.join(stage, filename);
      await fs.writeFile(item.stagedPath, data);
      return await atomicApply(root, mods, index, [item], [], {
        kind: "import",
      });
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  }
  async function restore(root) {
    const { mods, index } = await listMods(root);
    if (!index.lastBackup)
      throw new Error("Нет сохраненного изменения для отката.");
    if (!/^[\w-]+$/.test(index.lastBackup))
      throw new Error("Недопустимый путь резервной копии.");
    const backup = path.join(root, ".aurora-mods", "backups", index.lastBackup);
    const transaction = JSON.parse(
      await fs.readFile(path.join(backup, "transaction.json"), "utf8"),
    );
    for (const change of transaction.changes) {
      modFilename(change.filename);
      const mod = mods.find((m) => m.filename === change.filename);
      if (change.after ? mod?.sha512 !== change.after : mod)
        throw new Error(
          "После изменения файлы модов менялись вручную. Автоматический откат остановлен.",
        );
    }
    const stage = path.join(
      root,
      ".aurora-mods",
      "staging-" + crypto.randomUUID(),
    );
    await fs.mkdir(stage, { recursive: true });
    try {
      const staged = [];
      for (const change of transaction.changes.filter((c) => c.before)) {
        const dest = path.join(stage, change.filename);
        await fs.copyFile(path.join(backup, "files", change.filename), dest);
        const data = await fs.readFile(dest);
        const tracked = transaction.beforeIndex.files.find(
          (m) => m.filename === change.filename,
        );
        staged.push({
          ...inspectJar(data, change.filename),
          ...tracked,
          ...hashes(data),
          filename: change.filename,
          stagedPath: dest,
        });
      }
      return await atomicApply(
        root,
        mods,
        index,
        staged,
        transaction.changes.filter((c) => c.after).map((c) => c.filename),
        {
          kind: "restore",
          indexPatch: {
            profile: transaction.beforeIndex.profile || null,
            packSync: transaction.beforeIndex.packSync || null,
          },
        },
      );
    } finally {
      await fs.rm(stage, { recursive: true, force: true });
    }
  }
  return { list: listMods, identify, check, apply, update, importJar, restore };
}

export { stored as storedMod };
