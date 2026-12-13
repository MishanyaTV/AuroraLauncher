import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import AdmZip from "../server/archive.js";
import nbt from "prismarine-nbt";
import {
  syncServers,
  extract,
  installPack,
  prepareServer,
  ROOT,
  instanceDir,
  serverDir,
} from "../server/engine.js";
test("server auto-add preserves existing entries and avoids duplicates", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-nbt-"));
  try {
    await syncServers(dir, [
      { name: "My old server", address: "old.example.com" },
    ]);
    assert.equal(
      await syncServers(dir, [
        { name: "New name", address: "old.example.com" },
        { name: "Aurora", address: "localhost:25565" },
      ]),
      1,
    );
    assert.equal(
      await syncServers(dir, [{ name: "Aurora", address: "localhost:25565" }]),
      0,
    );
    const { parsed } = await nbt.parse(
      await fs.readFile(path.join(dir, "servers.dat")),
    );
    assert.deepEqual(nbt.simplify(parsed).servers, [
      { name: "My old server", ip: "old.example.com" },
      { name: "Aurora", ip: "localhost:25565" },
    ]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test("overrides are extracted only into their intended tree", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-zip-"));
  try {
    const zip = new AdmZip();
    zip.addFile("overrides/config/settings.json", Buffer.from('{"ok":true}'));
    zip.addFile("client-overrides/other", Buffer.from("client"));
    await extract(zip, "overrides/", dir);
    assert.equal(
      await fs.readFile(path.join(dir, "config/settings.json"), "utf8"),
      '{"ok":true}',
    );
    await assert.rejects(fs.access(path.join(dir, "other")));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test("Modrinth install respects client environment and server creates isolated compatible files", async () => {
  const original = globalThis.fetch;
  const id = "test-" + Date.now();
  const sid = id + "-server";
  const jar = new AdmZip();
  jar.addFile("fabric.mod.json", Buffer.from('{"environment":"client"}'));
  const pack = new AdmZip();
  pack.addFile(
    "modrinth.index.json",
    Buffer.from(
      JSON.stringify({
        formatVersion: 1,
        game: "minecraft",
        dependencies: { minecraft: "1.21.1", "fabric-loader": "0.16.0" },
        files: [
          {
            path: "mods/shared.jar",
            downloads: ["https://cdn.modrinth.com/shared"],
          },
          {
            path: "mods/client.jar",
            downloads: ["https://cdn.modrinth.com/client"],
            env: { server: "unsupported" },
          },
          {
            path: "mods/server.jar",
            downloads: ["https://cdn.modrinth.com/server"],
            env: { client: "unsupported" },
          },
        ],
      }),
    ),
  );
  pack.addFile("overrides/config/example.txt", Buffer.from("config"));
  pack.addFile("client-overrides/config/client.txt", Buffer.from("client"));
  pack.addFile("server-overrides/config/server.txt", Buffer.from("server"));
  const files = {
    "https://cdn.modrinth.com/pack": pack.toBuffer(),
    "https://cdn.modrinth.com/shared": Buffer.from("shared"),
    "https://cdn.modrinth.com/client": jar.toBuffer(),
    "https://cdn.modrinth.com/server": Buffer.from("server"),
  };
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/versions/installer"))
      return Response.json([{ version: "1.0.0" }]);
    return new Response(files[u] || Buffer.from("server jar"));
  };
  try {
    const info = await installPack(
      { source: "modrinth" },
      { files: [{ url: "https://cdn.modrinth.com/pack" }] },
      instanceDir(id),
      "",
      () => {},
    );
    assert.equal(info.loader, "Fabric");
    assert.equal(info.modCount, 2);
    await assert.rejects(
      fs.access(path.join(instanceDir(id), "mods/server.jar")),
    );
    await fs.mkdir(path.join(instanceDir(id), "saves/private-world"), {
      recursive: true,
    });
    const args = await prepareServer(
      { id, name: "Test", source: "modrinth", ...info },
      { id: sid, port: 25565, maxPlayers: 10, difficulty: "normal" },
      {},
      () => {},
    );
    assert.deepEqual(args, ["-jar", "server.jar", "nogui"]);
    await assert.rejects(
      fs.access(path.join(serverDir(sid), "mods/client.jar")),
    );
    await assert.rejects(
      fs.access(path.join(serverDir(sid), "config/client.txt")),
    );
    await assert.rejects(fs.access(path.join(serverDir(sid), "saves")));
    assert.equal(
      await fs.readFile(path.join(serverDir(sid), "mods/server.jar"), "utf8"),
      "server",
    );
    assert.equal(
      await fs.readFile(path.join(serverDir(sid), "config/server.txt"), "utf8"),
      "server",
    );
    assert.equal(
      await fs
        .readFile(path.join(instanceDir(id), "mods/client.jar"))
        .then(() => true),
      true,
    );
  } finally {
    globalThis.fetch = original;
    await fs.rm(instanceDir(id), { recursive: true, force: true });
    await fs.rm(serverDir(sid), { recursive: true, force: true });
  }
});
test("CurseForge installation routes mods, resource packs, and shaders to the right folders", async () => {
  const original = globalThis.fetch;
  const id = "curse-fixture-" + Date.now();
  const archive = new AdmZip();
  archive.addFile(
    "manifest.json",
    Buffer.from(
      JSON.stringify({
        minecraft: {
          version: "1.20.1",
          modLoaders: [{ id: "forge-47.4.0", primary: true }],
        },
        files: [
          { projectID: 1, fileID: 10, required: true },
          { projectID: 2, fileID: 20, required: true },
          { projectID: 3, fileID: 30, required: true },
        ],
        overrides: "overrides",
      }),
    ),
  );
  archive.addFile(
    "overrides/config/settings.txt",
    Buffer.from("shared settings"),
  );
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith("/pack.zip")) return new Response(archive.toBuffer());
    const file = u.match(/\/mods\/(\d+)\/files\//);
    if (file) {
      const n = Number(file[1]);
      return Response.json({
        data: {
          fileName: ["", "mod.jar", "textures.zip", "shaders.zip"][n],
          downloadUrl: "https://media.forgecdn.net/file-" + n,
          hashes: [],
        },
      });
    }
    const project = u.match(/\/mods\/(\d+)$/);
    if (project)
      return Response.json({
        data: { classId: [0, 6, 12, 6552][Number(project[1])] },
      });
    return new Response("fixture file");
  };
  try {
    const result = await installPack(
      { source: "curseforge", id: 123 },
      { id: 456, downloadUrl: "https://media.forgecdn.net/pack.zip" },
      instanceDir(id),
      "fake-api-key",
      () => {},
    );
    assert.equal(result.modCount, 1);
    assert.equal(result.loader, "Forge");
    assert.equal(result.loaderVersion, "47.4.0");
    for (const name of [
      "mods/mod.jar",
      "resourcepacks/textures.zip",
      "shaderpacks/shaders.zip",
      "config/settings.txt",
    ])
      await fs.access(path.join(instanceDir(id), name));
  } finally {
    globalThis.fetch = original;
    await fs.rm(instanceDir(id), { recursive: true, force: true });
  }
});
