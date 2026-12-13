import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import Archive from "../server/archive.js";
import { createModrinthSync } from "../server/modrinth-sync.js";
import { createModManager, listMods } from "../server/mods.js";
import { hashes } from "../server/mod-inspect.js";
import { readModIndex, writeModIndex } from "../server/mod-storage.js";
import { readPackContext } from "../server/pack-context.js";
const instance = {
  id: "sync-fixture",
  minecraft: "1.21.1",
  loader: "Fabric",
  loaderVersion: "0.16.0",
  source: "modrinth",
  projectId: "pack",
  versionId: "p1",
};
function jar(id, version, depends = {}) {
  const zip = new Archive();
  zip.addFile(
    "fabric.mod.json",
    Buffer.from(
      JSON.stringify({
        schemaVersion: 1,
        id,
        name: id,
        version,
        depends: { minecraft: "1.21.1", ...depends },
      }),
    ),
  );
  return zip.toBuffer();
}
async function isolated(run) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-sync-"));
  const original = globalThis.fetch;
  try {
    await run(root);
  } finally {
    globalThis.fetch = original;
    await fs.rm(root, { recursive: true, force: true });
  }
}
async function fixture(root) {
  const files = new Map(),
    versions = new Map(),
    projects = new Map();
  let corrupt = false;
  function mod(id, v, date, depends = {}) {
    const bytes = jar(id, v, depends);
    const vid = id + v;
    const url = "https://cdn.modrinth.com/fixture/" + vid;
    files.set(url, bytes);
    projects.set(id, {
      id,
      title: "Mod " + id,
      project_type: "mod",
      client_side: "required",
      server_side: "optional",
    });
    const version = {
      id: vid,
      project_id: id,
      version_number: v,
      name: id + " " + v,
      date_published: date,
      version_type: "release",
      game_versions: ["1.21.1"],
      loaders: ["fabric"],
      files: [{ filename: id + "-" + v + ".jar", url, hashes: hashes(bytes) }],
    };
    versions.set(vid, version);
    return {
      path: "mods/" + version.files[0].filename,
      hashes: hashes(bytes),
      downloads: [url],
      fileSize: bytes.length,
    };
  }
  const a1 = mod("alpha", "1.0.0", "2024-01-01"),
    a2 = mod("alpha", "2.0.0", "2025-01-01", { fabricloader: ">=0.17.0" }),
    a3 = mod("alpha", "3.0.0", "2026-01-01");
  const b1 = mod("removed", "1.0.0", "2024-01-01"),
    c1 = mod("added", "1.0.0", "2025-01-01", { alpha: ">=2.0.0" }),
    x1 = mod("personal", "1.0.0", "2024-01-01");
  const override1 = jar("override", "1.0.0"),
    override2 = jar("override", "2.0.0");
  const oldManifest = {
    formatVersion: 1,
    game: "minecraft",
    versionId: "old",
    name: "Fixture Pack",
    dependencies: { minecraft: "1.21.1", "fabric-loader": "0.16.0" },
    files: [a1, b1],
  };
  const newManifest = {
    ...oldManifest,
    versionId: "new",
    dependencies: { minecraft: "1.21.1", "fabric-loader": "0.17.0" },
    files: [a2, c1],
  };
  function pack(id, manifest, override, date) {
    const zip = new Archive();
    zip.addFile("modrinth.index.json", Buffer.from(JSON.stringify(manifest)));
    zip.addFile("overrides/mods/override.jar", override);
    zip.addFile(
      "overrides/config/settings.txt",
      Buffer.from("remote configuration"),
    );
    const data = zip.toBuffer();
    const url = "https://cdn.modrinth.com/fixture/" + id + ".mrpack";
    files.set(url, data);
    const version = {
      id,
      project_id: "pack",
      name: "Pack " + id,
      version_number: id,
      date_published: date,
      version_type: "release",
      game_versions: ["1.21.1"],
      loaders: ["fabric"],
      files: [
        { primary: true, filename: id + ".mrpack", url, hashes: hashes(data) },
      ],
    };
    versions.set(id, version);
    return data;
  }
  const oldZip = pack("p1", oldManifest, override1, "2024-01-01");
  pack("p2", newManifest, override2, "2025-01-01");
  pack(
    "mislabel",
    {
      ...newManifest,
      dependencies: { minecraft: "1.22", "fabric-loader": "0.17.0" },
    },
    override2,
    "2026-01-01",
  );
  projects.set("pack", {
    id: "pack",
    title: "Fixture Pack",
    project_type: "modpack",
  });
  await fs.mkdir(path.join(root, "mods"), { recursive: true });
  for (const f of [a1, b1, x1])
    await fs.writeFile(path.join(root, f.path), files.get(f.downloads[0]));
  await fs.writeFile(path.join(root, "mods/override.jar"), override1);
  await fs.writeFile(path.join(root, ".pack.zip"), oldZip);
  await fs.writeFile(
    path.join(root, ".modrinth-manifest.json"),
    JSON.stringify(oldManifest),
  );
  await fs.mkdir(path.join(root, "config"));
  await fs.writeFile(
    path.join(root, "config/settings.txt"),
    "my configuration",
  );
  await fs.mkdir(path.join(root, "saves/world"), { recursive: true });
  await fs.writeFile(path.join(root, "saves/world/level.dat"), "my world");
  await writeModIndex(root, {
    files: [
      {
        filename: path.basename(a1.path),
        source: "curseforge",
        projectId: "cf-alpha",
        versionId: "cf-1",
        ...a1.hashes,
      },
    ],
  });
  const request = async (url, key, options) => {
    const u = new URL(url);
    if (u.pathname === "/v2/version_files")
      return Object.fromEntries(
        [...versions.values()]
          .filter(
            (v) =>
              v.project_id !== "pack" &&
              v.files.some((f) =>
                options.body.hashes.includes(f.hashes[options.body.algorithm]),
              ),
          )
          .map((v) => [v.files[0].hashes[options.body.algorithm], v]),
      );
    if (u.pathname === "/v2/projects")
      return JSON.parse(u.searchParams.get("ids"))
        .map((id) => projects.get(id))
        .filter(Boolean);
    const project = u.pathname.match(/^\/v2\/project\/([^/]+)(\/version)?$/);
    if (project)
      return project[2]
        ? [...versions.values()].filter((v) => v.project_id === project[1])
        : projects.get(project[1]);
    const version = u.pathname.match(/^\/v2\/version\/(.+)$/);
    if (version) return versions.get(version[1]);
    throw new Error("Unmocked " + url);
  };
  globalThis.fetch = async (url) =>
    new Response(
      corrupt && !String(url).endsWith(".mrpack")
        ? Buffer.from("corrupt jar")
        : files.get(String(url)),
    );
  return {
    sync: createModrinthSync({ request }),
    request,
    files,
    versions,
    a1,
    a2,
    a3,
    b1,
    c1,
    x1,
    oldManifest,
    newManifest,
    oldZip,
    corrupt: () => {
      corrupt = true;
    },
  };
}
test("links existing CurseForge and local files to exact Modrinth versions without changing files", async () =>
  isolated(async (root) => {
    const f = await fixture(root);
    const before = (await listMods(root)).mods.map((m) => [
      m.filename,
      m.sha512,
    ]);
    const result = await f.sync.recognize(root);
    assert.equal(result.matched, 3);
    assert.equal(result.linked, 3);
    assert.equal(result.unmatched.length, 1);
    const mods = (await listMods(root)).mods;
    const alpha = mods.find((m) => m.projectId === "alpha");
    assert.equal(alpha.source, "modrinth");
    assert.equal(alpha.alternateSources.curseforge.projectId, "cf-alpha");
    assert.deepEqual(
      mods
        .map((m) => [m.filename, m.sha512])
        .sort((a, b) => a[0].localeCompare(b[0])),
      before.sort((a, b) => a[0].localeCompare(b[0])),
    );
    assert.equal((await f.sync.recognize(root)).linked, 0);
  }));
test("previews and synchronizes the pack composition, preserving personal mods, worlds and configuration", async () =>
  isolated(async (root) => {
    const f = await fixture(root);
    const plan = await f.sync.preview(root, instance, "p2");
    assert.deepEqual(plan.counts, {
      add: 1,
      replace: 2,
      remove: 1,
      conflicts: 0,
    });
    assert.equal(plan.preserved[0].filename, "personal-1.0.0.jar");
    assert.equal(plan.loaderChange.to, "0.17.0");
    assert.equal(
      (await listMods(root)).mods.some((m) => m.filename === "alpha-1.0.0.jar"),
      true,
    );
    await f.sync.apply(root, instance, plan.token);
    const current = await listMods(root);
    assert.deepEqual(current.mods.map((m) => m.filename).sort(), [
      "added-1.0.0.jar",
      "alpha-2.0.0.jar",
      "override.jar",
      "personal-1.0.0.jar",
    ]);
    assert.equal(current.index.profile.loaderVersion, "0.17.0");
    assert.equal(current.index.profile.versionId, "p2");
    assert.equal((await readPackContext(root)).manifest.versionId, "new");
    assert.equal(
      await fs.readFile(path.join(root, "config/settings.txt"), "utf8"),
      "my configuration",
    );
    assert.equal(
      await fs.readFile(path.join(root, "saves/world/level.dat"), "utf8"),
      "my world",
    );
    assert.deepEqual(await fs.readFile(path.join(root, ".pack.zip")), f.oldZip);
    await createModManager().restore(root);
    const reverted = await listMods(root);
    assert.deepEqual(reverted.mods.map((m) => m.filename).sort(), [
      "alpha-1.0.0.jar",
      "override.jar",
      "personal-1.0.0.jar",
      "removed-1.0.0.jar",
    ]);
    assert.equal(reverted.index.profile.loaderVersion, "0.16.0");
    assert.equal(reverted.index.profile.versionId, "p1");
    assert.equal((await readPackContext(root)).manifest.versionId, "old");
  }));
test("locally updated pack mods require explicit replacement confirmation", async () =>
  isolated(async (root) => {
    const f = await fixture(root);
    await fs.rm(path.join(root, f.a1.path));
    await fs.writeFile(
      path.join(root, f.a3.path),
      f.files.get(f.a3.downloads[0]),
    );
    const plan = await f.sync.preview(root, instance, "p2");
    assert.equal(plan.counts.conflicts, 1);
    assert.equal(
      plan.changes.find((c) => c.conflict).current.filename,
      "alpha-3.0.0.jar",
    );
    await assert.rejects(
      f.sync.apply(root, instance, plan.token),
      /Подтвердите/,
    );
    await fs.access(path.join(root, f.a3.path));
    await f.sync.apply(root, instance, plan.token, true);
    await fs.access(path.join(root, f.a2.path));
  }));
test("stale plans, wrong Minecraft, hash failures and tokens from other instances cannot modify a pack", async () =>
  isolated(async (root) => {
    const f = await fixture(root);
    await assert.rejects(
      f.sync.preview(root, instance, "mislabel"),
      /не меняет Minecraft/,
    );
    const plan = await f.sync.preview(root, instance, "p2");
    await assert.rejects(
      f.sync.apply(root, { ...instance, id: "another" }, plan.token),
      /устарел/,
    );
    await fs.writeFile(
      path.join(root, "mods/new-personal.jar"),
      jar("extra", "1.0.0"),
    );
    await assert.rejects(
      f.sync.apply(root, instance, plan.token),
      /изменились/,
    );
    await fs.rm(path.join(root, "mods/new-personal.jar"));
    const next = await f.sync.preview(root, instance, "p2");
    f.corrupt();
    await assert.rejects(
      f.sync.apply(root, instance, next.token),
      /Контрольная сумма/,
    );
    await fs.access(path.join(root, f.a1.path));
    await fs.access(path.join(root, f.b1.path));
    assert.equal((await readModIndex(root)).packSync, undefined);
  }));
test("expires previews and detects external changes made while downloading", async () =>
  isolated(async (root) => {
    const f = await fixture(root);
    const plan = await f.sync.preview(root, instance, "p2");
    const fetch = globalThis.fetch;
    let changed = false;
    globalThis.fetch = async (url) => {
      if (!changed && !String(url).endsWith(".mrpack")) {
        changed = true;
        await fs.writeFile(
          path.join(root, "mods/new-personal.jar"),
          jar("new_personal", "1.0.0"),
        );
      }
      return fetch(url);
    };
    await assert.rejects(
      f.sync.apply(root, instance, plan.token),
      /во время скачивания/,
    );
    await fs.access(path.join(root, f.a1.path));
    await fs.access(path.join(root, "mods/new-personal.jar"));
    assert.equal((await readModIndex(root)).packSync, undefined);
    let time = 0;
    const expiry = createModrinthSync({ request: f.request, now: () => time });
    const expiring = await expiry.preview(root, instance, "p2");
    time = 11 * 60 * 1000;
    await assert.rejects(
      expiry.apply(root, instance, expiring.token),
      /устарел/,
    );
  }));
