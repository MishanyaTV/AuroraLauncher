import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import Archive from "../server/archive.js";

test("API persists settings, creates isolated instances, and controls a server process", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-api-"));
  process.env.AURORA_DATA_DIR = dir;
  process.env.PORT = "0";
  const nativeFetch = globalThis.fetch;
  let holdModCheck = false,
    releaseModCheck;
  globalThis.fetch = async (url, options) => {
    const u = String(url);
    if (u.startsWith("http://127.0.0.1:")) return nativeFetch(url, options);
    if (u.includes("meta.fabricmc.net/v2/versions/loader/"))
      return Response.json([{ loader: { version: "0.16.0", stable: true } }]);
    if (u.includes("meta.quiltmc.org/v3/versions/loader/"))
      return Response.json([{ loader: { version: "0.29.2", stable: true } }]);
    if (u.includes("promotions_slim.json"))
      return Response.json({ promos: { "1.21.1-recommended": "52.0.0" } });
    if (u.includes("neoforged.net") && u.endsWith("maven-metadata.xml"))
      return new Response(
        "<metadata><version>21.1.10</version><version>21.2.1</version></metadata>",
      );
    if (u.includes("api.modrinth.com/v2/version_files")) {
      if (holdModCheck)
        return new Promise((resolve) => {
          releaseModCheck = () => resolve(Response.json({}));
        });
      return Response.json({});
    }
    if (u.includes("version_manifest_v2"))
      return Response.json({
        versions: [
          { id: "1.21.1", url: "https://piston-meta.mojang.com/test-version" },
        ],
      });
    if (u.includes("test-version"))
      return Response.json({
        downloads: {
          server: { url: "https://piston-data.mojang.com/server.jar" },
        },
      });
    return new Response("fixture jar");
  };
  let backend;
  try {
    const fakeJava = path.join(dir, "fixture-java");
    await fs.writeFile(
      fakeJava,
      `#!/usr/bin/env node\nconsole.log('Done (fixture server)');\nrequire('node:readline').createInterface({input:process.stdin}).on('line',line=>{console.log('command: '+line);if(line==='stop')process.exit(0);});\n`,
      { mode: 0o700 },
    );
    backend = await import("../server/index.js");
    if (!backend.httpServer.listening)
      await once(backend.httpServer, "listening");
    const base = "http://127.0.0.1:" + backend.httpServer.address().port;
    const request = async (route, body, method) => {
      const response = await nativeFetch(base + "/api" + route, {
        method: method || (body ? "POST" : "GET"),
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
      return { status: response.status, data: await response.json() };
    };
    assert.equal((await request("/health")).data.ok, true);
    const blocked = await nativeFetch(base + "/api/settings", {
      method: "POST",
      headers: {
        origin: "https://unrelated.example",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    assert.equal(blocked.status, 403);
    assert.equal(
      (await request("/catalog?source=curseforge")).data.code,
      "CF_KEY_REQUIRED",
    );
    const settings = {
      javaPath: fakeJava,
      memory: 2048,
      username: "TestPlayer",
      autoServers: true,
      globalServers: [{ name: "Friends", address: "play.example.com:25565" }],
      curseforgeKey: "test-secret",
    };
    assert.equal((await request("/settings", settings)).status, 200);
    assert.equal(
      (await request("/state")).data.settings.curseforgeKey,
      undefined,
    );
    const invalid = await request("/settings", {
      ...settings,
      globalServers: [{ name: "Bad", address: "host\nstop" }],
    });
    assert.equal(invalid.status, 400);
    assert.equal(
      (await request("/state")).data.capabilities.microsoftLogin,
      false,
    );
    const browserLogin = await request("/auth/login", {});
    assert.equal(browserLogin.data.code, "DESKTOP_REQUIRED");
    const localProfile = await request("/profile/local", {
      username: "NewLocalPlayer",
    });
    assert.equal(localProfile.status, 200);
    assert.equal(
      (await request("/state")).data.settings.username,
      "NewLocalPlayer",
    );
    assert.equal(
      (await request("/state")).data.settings.hasCurseforgeKey,
      true,
    );
    assert.equal((await request("/state")).data.settings.memory, 2048);
    assert.equal(
      (await request("/profile/local", { username: "bad name" })).status,
      400,
    );
    assert.equal(
      (await request("/state")).data.settings.username,
      "NewLocalPlayer",
    );
    for (const [loader, version] of [
      ["Fabric", "0.16.0"],
      ["Forge", "52.0.0"],
      ["NeoForge", "21.1.10"],
      ["Quilt", "0.29.2"],
    ]) {
      const available = await request(
        "/loaders?" + new URLSearchParams({ minecraft: "1.21.1", loader }),
      );
      assert.equal(available.status, 200);
      assert.ok(available.data.some((v) => v.version === version));
      const created = await request("/instances", {
        name: loader + " world",
        minecraft: "1.21.1",
        loader,
        loaderVersion: version,
      });
      assert.equal(created.status, 200);
      assert.equal(created.data.loader, loader);
      assert.equal(created.data.loaderVersion, version);
      assert.equal(
        (
          await request("/instances", {
            name: "Bad",
            minecraft: "1.21.1",
            loader,
            loaderVersion: "invalid",
          })
        ).status,
        400,
      );
      assert.equal(
        (await request("/instances/" + created.data.id, null, "DELETE")).status,
        200,
      );
    }
    assert.equal(
      (
        await request("/instances", {
          name: "Bad",
          minecraft: "1.21.1",
          loader: "Unknown",
        })
      ).status,
      400,
    );
    const first = (
      await request("/instances", { name: "First world", minecraft: "1.21.1" })
    ).data;
    const second = (
      await request("/instances", { name: "Second world", minecraft: "1.21.1" })
    ).data;
    assert.notEqual(first.id, second.id);
    await fs.access(path.join(dir, "instances", first.id, "servers.dat"));
    await fs.access(path.join(dir, "instances", second.id, "servers.dat"));
    assert.equal((await request("/sync-servers", {})).data.count, 0);
    const modBase = "/instances/" + second.id + "/mods";
    assert.equal((await request(modBase)).data.mods.length, 0);
    const loaderList = await request(modBase + "/loaders/Fabric");
    assert.equal(loaderList.data[0].version, "0.16.0");
    assert.equal(
      (
        await request(modBase + "/loader", {
          loader: "Fabric",
          version: "not-a-real-version",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(modBase + "/loader", {
          loader: "Fabric",
          version: "0.16.0",
        })
      ).status,
      200,
    );
    const zip = new Archive();
    zip.addFile(
      "fabric.mod.json",
      Buffer.from(
        JSON.stringify({
          schemaVersion: 1,
          id: "api_fixture",
          name: "API Fixture",
          version: "1.0.0",
          depends: { minecraft: "1.21.1", fabricloader: ">=0.15.0" },
        }),
      ),
    );
    const imported = await nativeFetch(
      base + "/api" + modBase + "/import?filename=fixture.jar",
      {
        method: "POST",
        headers: { "Content-Type": "application/java-archive" },
        body: zip.toBuffer(),
      },
    );
    assert.equal(imported.status, 200);
    assert.equal((await request(modBase)).data.mods[0].name, "API Fixture");
    assert.equal((await request(modBase + "/sync/pack")).data.available, false);
    const recognized = await request(modBase + "/sync/recognize", {});
    assert.equal(recognized.status, 200);
    assert.equal(recognized.data.unmatched.length, 1);
    assert.equal(
      (
        await request(modBase + "/sync/preview", {
          versionId: "unrelated-pack",
        })
      ).status,
      400,
    );
    assert.equal(
      (await request(modBase + "/sync/apply", { token: "missing-token" }))
        .status,
      400,
    );

    assert.equal(
      (await request("/state")).data.instances.find((i) => i.id === second.id)
        .modCount,
      1,
    );
    assert.equal(
      (await request(modBase + "/update", { filenames: [] })).status,
      400,
    );
    holdModCheck = true;
    const checking = request(modBase + "/check", {});
    await until(async () => !!releaseModCheck);
    assert.equal(
      (await request("/instances/" + second.id + "/launch", {})).status,
      400,
    );
    assert.equal(
      (await request("/instances/" + second.id, null, "DELETE")).status,
      400,
    );
    releaseModCheck();
    holdModCheck = false;
    assert.equal((await checking).status, 200);
    assert.equal((await request(modBase + "/restore", {})).status, 200);
    assert.equal((await request(modBase)).data.mods.length, 0);
    const indexFile = path.join(
      dir,
      "instances",
      second.id,
      ".aurora-mods.json",
    );
    const localIndex = JSON.parse(await fs.readFile(indexFile, "utf8"));
    await fs.writeFile(
      indexFile,
      JSON.stringify({
        ...localIndex,
        profile: {
          minecraft: "1.21.1",
          loader: "Fabric",
          loaderVersion: "0.17.0",
          source: "local",
          projectId: null,
          versionId: null,
        },
      }),
    );
    const ready = path.join(dir, "instances", second.id, ".runtime-ready.json");
    await fs.writeFile(ready, '{"version":"old-profile"}');
    assert.equal(
      (await request(modBase)).data.instance.loaderVersion,
      "0.17.0",
    );
    await assert.rejects(fs.access(ready));

    assert.equal(
      (
        await request("/servers", {
          instanceId: first.id,
          port: 25565,
          eula: false,
        })
      ).status,
      400,
    );
    // The fake process below never starts Minecraft or contacts a game server.
    const created = await request("/servers", {
      instanceId: first.id,
      name: "Fixture",
      port: 25565,
      memory: 2048,
      maxPlayers: 5,
      eula: true,
    });
    assert.equal(created.status, 200);
    const id = created.data.id;
    async function until(fn) {
      for (let n = 0; n < 50; n++) {
        const value = await fn();
        if (value) return value;
        await new Promise((r) => setTimeout(r, 30));
      }
      throw new Error("Timed out waiting for fixture state");
    }
    await until(async () => {
      const d = (await request("/state")).data;
      return d.servers.find((s) => s.id === id)?.prepared;
    });
    assert.equal((await request("/servers/" + id + "/start", {})).status, 200);
    assert.equal((await request("/servers/" + id + "/start", {})).status, 400);
    await until(async () => {
      const l = (await request("/logs/" + id)).data;
      return l.some((x) => x.text.includes("Done"));
    });
    assert.equal(
      (await request("/servers/" + id + "/command", { command: "list" }))
        .status,
      200,
    );
    await until(async () =>
      (await request("/logs/" + id)).data.some((x) =>
        x.text.includes("command: list"),
      ),
    );
    assert.equal(
      (await request("/servers/" + id + "/command", { command: "list\nstop" }))
        .status,
      400,
    );
    assert.equal(
      (await request("/instances/" + first.id, null, "DELETE")).status,
      400,
    );
    assert.equal((await request("/servers/" + id + "/stop", {})).status, 200);
    await until(
      async () =>
        (await request("/state")).data.servers[0].status === "stopped",
    );
    assert.equal((await request("/servers/" + id, null, "DELETE")).status, 200);
    assert.equal(
      (await request("/instances/" + first.id, null, "DELETE")).status,
      200,
    );
    const disk = JSON.parse(
      await fs.readFile(path.join(dir, "state.json"), "utf8"),
    );
    assert.equal(disk.instances.length, 1);
    assert.equal(disk.instances[0].id, second.id);
    assert.equal(disk.settings.username, "NewLocalPlayer");
  } finally {
    if (backend) await backend.shutdown();
    globalThis.fetch = nativeFetch;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
