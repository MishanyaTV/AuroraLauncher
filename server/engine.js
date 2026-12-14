import { parseModJson } from "./mod-json.js";
import { readPackContext } from "./pack-context.js";
import { readModIndex, writeModIndex } from "./mod-storage.js";
import { javaExecutable } from "./java.js";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import AdmZip from "./archive.js";
import nbt from "prismarine-nbt";
import { Version, launch } from "@xmcl/core";
import {
  install,
  installDependencies,
  installFabric,
  installQuiltVersion,
  installForge,
  installNeoForged,
} from "@xmcl/installer";
import { safePath, verifyHash, loaderOf } from "./utils.js";
export const ROOT = path.resolve(process.env.AURORA_DATA_DIR || ".aurora");
export const instanceDir = (id) => safePath(path.join(ROOT, "instances"), id);
export const serverDir = (id) => safePath(path.join(ROOT, "servers"), id);
export async function json(url, key, options = {}) {
  const r = await fetch(url, {
    headers: {
      "User-Agent": "AuroraLauncher/0.1.6 (desktop Minecraft launcher)",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(key ? { "x-api-key": key } : {}),
    },
    method: options.method || (options.body ? "POST" : "GET"),
    body: options.body ? JSON.stringify(options.body) : undefined,
    signal: AbortSignal.timeout(45000),
  });
  if (!r.ok)
    throw new Error(
      `Источник вернул HTTP ${r.status}${r.status === 403 ? ": проверьте API-ключ и разрешение автора на скачивание" : ""}`,
    );
  return r.json();
}
export async function download(url, target, hashes) {
  const u = new URL(url);
  const allowed = [
    "modrinth.com",
    "forgecdn.net",
    "minecraft.net",
    "mojang.com",
    "fabricmc.net",
    "quiltmc.org",
    "minecraftforge.net",
    "neoforged.net",
  ];
  if (
    u.protocol !== "https:" ||
    !allowed.some((d) => u.hostname === d || u.hostname.endsWith("." + d))
  )
    throw new Error("Неподдерживаемый адрес загрузки");
  const r = await fetch(u, { signal: AbortSignal.timeout(180000) });
  if (!r.ok) throw new Error(`Ошибка скачивания: HTTP ${r.status}`);
  const data = Buffer.from(await r.arrayBuffer());
  verifyHash(data, hashes);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target + ".part", data);
  await fs.rename(target + ".part", target);
}
export async function extract(zip, prefix, root) {
  for (const entry of zip.getEntries()) {
    if (!entry.entryName.startsWith(prefix) || entry.isDirectory) continue;
    const relative = entry.entryName.slice(prefix.length);
    if (!relative) continue;
    if (((entry.attr >>> 16) & 0xf000) === 0xa000)
      throw new Error("Символические ссылки в архиве запрещены");
    const dest = safePath(root, relative);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, entry.getData());
  }
}
export async function installPack(project, version, root, key, report) {
  await fs.mkdir(root, { recursive: true });
  const packFile = path.join(root, ".pack.zip");
  if (project.source === "modrinth") {
    const file = version.files.find((f) => f.primary) || version.files[0];
    await download(file.url, packFile, file.hashes);
    const zip = new AdmZip(packFile);
    const entry = zip.getEntry("modrinth.index.json");
    if (!entry) throw new Error("Архив не содержит modrinth.index.json");
    const manifest = JSON.parse(entry.getData().toString());
    if (manifest.game !== "minecraft" || manifest.formatVersion !== 1)
      throw new Error("Неподдерживаемый формат модпака");
    const files = manifest.files.filter((f) => f.env?.client !== "unsupported");
    let done = 0;
    for (const f of files) {
      report(++done, files.length, f.path);
      await download(f.downloads[0], safePath(root, f.path), f.hashes);
    }
    await extract(zip, "overrides/", root);
    await extract(zip, "client-overrides/", root);
    await fs.writeFile(
      path.join(root, ".modrinth-manifest.json"),
      JSON.stringify(manifest),
    );
    await writeModIndex(root, {
      files: files
        .filter(
          (f) =>
            f.path.startsWith("mods/") && f.path.toLowerCase().endsWith(".jar"),
        )
        .map((f) => ({
          filename: path.basename(f.path),
          source: "modrinth",
          env: f.env,
          sha1: f.hashes?.sha1,
          sha512: f.hashes?.sha512,
        })),
    });
    return {
      minecraft: manifest.dependencies.minecraft,
      ...loaderOf(manifest.dependencies),
      modCount: files.filter((f) => f.path.startsWith("mods/")).length,
    };
  }
  let url = version.downloadUrl;
  if (!url)
    url = (
      await json(
        `https://api.curseforge.com/v1/mods/${project.id}/files/${version.id}/download-url`,
        key,
      )
    ).data;
  if (!url)
    throw new Error("Автор запретил автоматическую загрузку этого модпака");
  await download(url, packFile, {
    sha1: version.hashes?.find((h) => h.algo === 1)?.value,
  });
  const zip = new AdmZip(packFile);
  const entry = zip.getEntry("manifest.json");
  if (!entry) throw new Error("Архив не содержит manifest.json");
  const manifest = JSON.parse(entry.getData().toString());
  let done = 0;
  const fileMap = [];
  const trackedMods = [];
  for (const f of manifest.files.filter((f) => f.required !== false)) {
    report(++done, manifest.files.length, `Мод ${f.projectID}`);
    const info = (
      await json(
        `https://api.curseforge.com/v1/mods/${f.projectID}/files/${f.fileID}`,
        key,
      )
    ).data;
    const link =
      info.downloadUrl ||
      (
        await json(
          `https://api.curseforge.com/v1/mods/${f.projectID}/files/${f.fileID}/download-url`,
          key,
        )
      ).data;
    if (!link)
      throw new Error(
        `Автор мода ${info.displayName} запретил автоматическое скачивание`,
      );
    const projectInfo = (
      await json(`https://api.curseforge.com/v1/mods/${f.projectID}`, key)
    ).data;
    const folder =
      projectInfo.classId === 12
        ? "resourcepacks"
        : projectInfo.classId === 6552
          ? "shaderpacks"
          : "mods";
    await download(link, safePath(root, folder + "/" + info.fileName), {
      sha1: info.hashes?.find((h) => h.algo === 1)?.value,
    });
    if (folder === "mods") {
      fileMap.push(info.fileName);
      trackedMods.push({
        filename: info.fileName,
        source: "curseforge",
        projectId: String(f.projectID),
        versionId: String(info.id || f.fileID),
        name: projectInfo.name || info.displayName || info.fileName,
        version: info.displayName,
        date: info.fileDate,
        icon: projectInfo.logo?.url,
        sha1: crypto
          .createHash("sha1")
          .update(await fs.readFile(safePath(root, "mods/" + info.fileName)))
          .digest("hex"),
      });
    }
  }
  await extract(zip, (manifest.overrides || "overrides") + "/", root);
  await writeModIndex(root, { files: trackedMods });
  const l =
    manifest.minecraft.modLoaders.find((l) => l.primary) ||
    manifest.minecraft.modLoaders[0];
  const [kind, ...v] = (l?.id || "vanilla").split("-");
  return {
    minecraft: manifest.minecraft.version,
    loader:
      {
        forge: "Forge",
        neoforge: "NeoForge",
        fabric: "Fabric",
        quilt: "Quilt",
      }[kind] || "Vanilla",
    loaderVersion: v.join("-"),
    modCount: fileMap.length,
  };
}
export async function syncServers(root, servers) {
  const dest = path.join(root, "servers.dat");
  let existing = [];
  try {
    const { parsed } = await nbt.parse(await fs.readFile(dest));
    existing = nbt.simplify(parsed).servers || [];
  } catch (e) {
    if (e.code !== "ENOENT")
      throw new Error("Не удалось прочитать servers.dat: " + e.message);
  }
  const added = servers
    .filter((s) => !existing.some((e) => e.ip === s.address))
    .map((s) => ({ name: s.name, ip: s.address }));
  const values = [...existing, ...added].map((s) =>
    Object.fromEntries(
      Object.entries(s)
        .filter(([k, v]) => typeof v === "string" || typeof v === "number")
        .map(([k, v]) => [
          k,
          typeof v === "number"
            ? { type: "byte", value: v }
            : { type: "string", value: v },
        ]),
    ),
  );
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(
    dest,
    nbt.writeUncompressed({
      type: "compound",
      name: "",
      value: {
        servers: { type: "list", value: { type: "compound", value: values } },
      },
    }),
  );
  return added.length;
}
function run(java, args, cwd, log) {
  return new Promise((resolve, reject) => {
    const p = spawn(java, args, { cwd, windowsHide: true });
    p.stdout.on("data", (d) => log(d.toString()));
    p.stderr.on("data", (d) => log(d.toString()));
    p.on("error", reject);
    p.on("exit", (c) =>
      c === 0
        ? resolve()
        : reject(
            new Error(
              `Java завершилась с кодом ${c}. Проверьте версию Java и журнал.`,
            ),
          ),
    );
  });
}
export async function prepareClient(instance, settings, log) {
  const root = instanceDir(instance.id);
  const readyFile = path.join(root, ".runtime-ready.json");
  let version;
  try {
    const ready = JSON.parse(await fs.readFile(readyFile, "utf8"));
    version = await Version.parse(root, ready.version);
  } catch {
    log(
      "Установка Minecraft, библиотек и ресурсов. Первая подготовка может занять несколько минут…",
    );
    const manifest = await json(
      "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
    );
    const meta = manifest.versions.find((v) => v.id === instance.minecraft);
    if (!meta) throw new Error("Версия Minecraft не найдена");
    await install(meta, root);
    let id = instance.minecraft;
    if (instance.loader === "Fabric")
      id = await installFabric({
        minecraftVersion: instance.minecraft,
        version: instance.loaderVersion,
        minecraft: root,
      });
    if (instance.loader === "Quilt")
      id = await installQuiltVersion({
        minecraftVersion: instance.minecraft,
        version: instance.loaderVersion,
        minecraft: root,
      });
    if (instance.loader === "Forge")
      id = await installForge(
        { mcversion: instance.minecraft, version: instance.loaderVersion },
        root,
        { java: javaExecutable(settings.javaPath) },
      );
    if (instance.loader === "NeoForge")
      id = await installNeoForged("neoforge", instance.loaderVersion, root, {
        java: javaExecutable(settings.javaPath),
      });
    version = await Version.parse(root, id);
    await installDependencies(version);
    await fs.writeFile(readyFile, JSON.stringify({ version: id }));
  }
  log("Файлы готовы. Запуск Java…");
  return {
    gamePath: root,
    resourcePath: root,
    javaPath: javaExecutable(settings.javaPath),
    version,
    minMemory: 1024,
    maxMemory: settings.memory,
    launcherName: "AuroraLauncher",
    launcherBrand: "AuroraLauncher",
    gameName: "AuroraLauncher",
  };
}
export async function prepareServer(instance, server, settings, log) {
  const root = serverDir(server.id);
  const source = instanceDir(instance.id);
  await fs.mkdir(root, { recursive: true });
  // Copy only pack data; never copy player worlds, accounts, or launcher internals.
  for (const dir of [
    "mods",
    "config",
    "defaultconfigs",
    "kubejs",
    "scripts",
    "global_packs",
  ]) {
    try {
      await fs.cp(path.join(source, dir), path.join(root, dir), {
        recursive: true,
      });
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  let packContext;
  if (instance.source === "modrinth") {
    packContext = await readPackContext(source);
    const manifest = packContext.manifest;
    for (const file of manifest.files) {
      const target = safePath(root, file.path);
      if (file.env?.server === "unsupported") {
        await fs.rm(target, { force: true });
        log(`Пропущен клиентский файл: ${file.path}`);
      } else if (file.env?.client === "unsupported")
        await download(file.downloads[0], target, file.hashes);
    }
    const zip = new AdmZip(packContext.archivePath);
    for (const entry of zip
      .getEntries()
      .filter(
        (e) => e.entryName.startsWith("client-overrides/") && !e.isDirectory,
      ))
      await fs.rm(
        safePath(root, entry.entryName.slice("client-overrides/".length)),
        { force: true },
      );
    await extract(zip, "overrides/", root);
    await extract(zip, "server-overrides/", root);
    for (const file of manifest.files.filter(
      (f) => f.env?.server === "unsupported",
    ))
      await fs.rm(safePath(root, file.path), { force: true });
  }
  const modIndex = await readModIndex(source);
  if (modIndex.customized) {
    await fs.rm(path.join(root, "mods"), { recursive: true, force: true });
    await fs.mkdir(path.join(root, "mods"), { recursive: true });
    await fs
      .cp(path.join(source, "mods"), path.join(root, "mods"), {
        recursive: true,
      })
      .catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
    if (instance.source === "modrinth") {
      const manifest = packContext.manifest;
      for (const f of manifest.files.filter(
        (f) =>
          f.path.startsWith("mods/") &&
          f.env?.client === "unsupported" &&
          f.env?.server !== "unsupported",
      ))
        await download(f.downloads[0], safePath(root, f.path), f.hashes);
    }
  }
  for (const mod of modIndex.files.filter(
    (m) => m.env?.server === "unsupported",
  )) {
    if (path.basename(mod.filename) !== mod.filename)
      throw new Error("Недопустимый путь мода в индексе");
    await fs.rm(safePath(root, "mods/" + mod.filename), { force: true });
  }
  // Detect Fabric client-only mods even when the pack omitted environment metadata.
  const mods = await fs.readdir(path.join(root, "mods")).catch(() => []);
  for (const file of mods.filter((f) => f.endsWith(".jar"))) {
    try {
      const z = new AdmZip(path.join(root, "mods", file));
      const meta = z.getEntry("fabric.mod.json");
      if (
        meta &&
        parseModJson(meta.getData().toString()).environment === "client"
      ) {
        await fs.rm(path.join(root, "mods", file));
        log(`Пропущен клиентский мод: ${file}`);
      }
    } catch {
      /* Not every loader uses Fabric metadata. */
    }
  }
  let args;
  if (["Fabric", "Quilt"].includes(instance.loader)) {
    if (instance.loader === "Quilt")
      throw new Error(
        "Автоматическое создание Quilt-сервера пока не поддерживается",
      );
    const installers = await json(
      "https://meta.fabricmc.net/v2/versions/installer",
    );
    await download(
      `https://meta.fabricmc.net/v2/versions/loader/${instance.minecraft}/${instance.loaderVersion}/${installers[0].version}/server/jar`,
      path.join(root, "server.jar"),
    );
    args = ["-jar", "server.jar", "nogui"];
  } else {
    const manifest = await json(
      "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json",
    );
    const match = manifest.versions.find((v) => v.id === instance.minecraft);
    if (!match) throw new Error("Версия Minecraft не найдена");
    const meta = await json(match.url);
    await download(meta.downloads.server.url, path.join(root, "server.jar"), {
      sha1: meta.downloads.server.sha1,
    });
    args = ["-jar", "server.jar", "nogui"];
    if (["Forge", "NeoForge"].includes(instance.loader)) {
      const neo = instance.loader === "NeoForge";
      const ver = neo
        ? instance.loaderVersion
        : `${instance.minecraft}-${instance.loaderVersion}`;
      const base = neo
        ? "https://maven.neoforged.net/releases/net/neoforged/neoforge"
        : "https://maven.minecraftforge.net/net/minecraftforge/forge";
      const artifact = neo ? "neoforge" : "forge";
      await download(
        `${base}/${ver}/${artifact}-${ver}-installer.jar`,
        path.join(root, "installer.jar"),
      );
      await run(
        javaExecutable(settings.javaPath),
        ["-jar", "installer.jar", "--installServer"],
        root,
        log,
      );
      const argsFile = `libraries/${neo ? "net/neoforged/neoforge" : "net/minecraftforge/forge"}/${ver}/${process.platform === "win32" ? "win" : "unix"}_args.txt`;
      try {
        await fs.access(path.join(root, argsFile));
        args = ["@" + argsFile, "nogui"];
      } catch {
        const jars = (await fs.readdir(root)).filter(
          (f) =>
            /^(forge|neoforge).*\.jar$/.test(f) && !f.includes("installer"),
        );
        if (!jars.length)
          throw new Error("Установщик не создал серверный исполняемый файл");
        args = ["-jar", jars[0], "nogui"];
      }
    }
  }
  await fs.writeFile(path.join(root, "eula.txt"), "eula=true\n");
  await fs.writeFile(
    path.join(root, "server.properties"),
    `server-port=${server.port}\nmax-players=${server.maxPlayers}\nmotd=Aurora • ${instance.name.replace(/[\r\n]/g, "")}\nonline-mode=true\ndifficulty=${server.difficulty}\ngamemode=survival\nenable-command-block=false\n`,
  );
  return args;
}
export const launchClient = (options) => launch(options);
export function offlineAuth(name) {
  const bytes = crypto
    .createHash("md5")
    .update("OfflinePlayer:" + name)
    .digest();
  bytes[6] = (bytes[6] & 15) | 48;
  bytes[8] = (bytes[8] & 63) | 128;
  return { name, uuid: bytes.toString("hex"), access_token: "0" };
}
