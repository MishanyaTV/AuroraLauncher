import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Archive from "../server/archive.js";
import { createModManager, listMods } from "../server/mods.js";
import {
  hashes,
  inspectJar,
  matchesRange,
  validateDependencies,
} from "../server/mod-inspect.js";
import { writeModIndex } from "../server/mod-storage.js";

const instance = {
  minecraft: "1.21.1",
  loader: "Fabric",
  loaderVersion: "0.16.0",
};
function fabric(id, version, depends = {}, nested = {}) {
  const zip = new Archive();
  zip.addFile(
    "fabric.mod.json",
    Buffer.from(
      JSON.stringify({
        schemaVersion: 1,
        id,
        name: id,
        version,
        authors: ["Aurora tests"],
        depends: { minecraft: "1.21.1", fabricloader: ">=0.15.0", ...depends },
        jars: Object.keys(nested).map((file) => ({ file })),
      }),
    ),
  );
  for (const [file, data] of Object.entries(nested)) zip.addFile(file, data);
  return zip.toBuffer();
}
function forge(id, version, range = "[1.20.1,1.21)") {
  const zip = new Archive();
  zip.addFile(
    "META-INF/mods.toml",
    Buffer.from(
      `modLoader="javafml"\nloaderVersion="[47,)"\nlicense="MIT"\n[[mods]]\nmodId="${id}"\nversion="${version}"\ndisplayName="${id}"\n[[dependencies.${id}]]\nmodId="minecraft"\nmandatory=true\nversionRange="${range}"\n`,
    ),
  );
  return zip.toBuffer();
}
function fixture() {
  const files = new Map();
  const versions = new Map();
  const projects = new Map();
  let corrupt = false;
  function version(project, id, number, date, options = {}) {
    const data = options.data || fabric(project, number, options.depends);
    const url = "https://cdn.modrinth.com/test/" + id + ".jar";
    files.set(url, data);
    projects.set(project, {
      id: project,
      title: project,
      project_type: "mod",
      client_side: "required",
      server_side: "optional",
    });
    const v = {
      id,
      project_id: project,
      name: project + " " + number,
      version_number: number,
      date_published: date,
      version_type: options.type || "release",
      game_versions: [options.game || "1.21.1"],
      loaders: [options.loader || "fabric"],
      dependencies: options.dependencies || [],
      files: [
        {
          filename: options.filename || project + "-" + number + ".jar",
          url,
          primary: true,
          hashes: hashes(data),
        },
      ],
    };
    versions.set(id, v);
    return v;
  }
  version("library", "lib1", "1.0.0", "2024-01-01T00:00:00Z");
  version("example", "v1", "1.0.0", "2024-02-01T00:00:00Z", {
    depends: { library: ">=1.0.0" },
    dependencies: [{ dependency_type: "required", project_id: "library" }],
  });
  version("example", "v2", "2.0.0", "2025-01-01T00:00:00Z", {
    depends: { library: ">=1.0.0" },
    dependencies: [{ dependency_type: "required", project_id: "library" }],
  });
  version("example", "beta", "3.0.0-beta.1", "2026-01-01T00:00:00Z", {
    type: "beta",
  });
  version("example", "wrongmc", "9.0.0", "2026-02-01T00:00:00Z", {
    game: "1.22",
  });
  version("example", "wrongloader", "8.0.0", "2026-02-01T00:00:00Z", {
    loader: "forge",
  });
  const request = async (url, key, options) => {
    const u = new URL(url);
    if (u.pathname === "/v2/version_files")
      return Object.fromEntries(
        [...versions.values()]
          .filter((v) => options.body.hashes.includes(v.files[0].hashes.sha512))
          .map((v) => [v.files[0].hashes.sha512, v]),
      );
    const v = u.pathname.match(/^\/v2\/version\/(.+)$/);
    if (v) return versions.get(decodeURIComponent(v[1]));
    const p = u.pathname.match(/^\/v2\/project\/([^/]+)(\/version)?$/);
    if (p)
      return p[2]
        ? [...versions.values()].filter((v) => v.project_id === p[1])
        : projects.get(p[1]);
    throw new Error("Unmocked provider request: " + url);
  };
  return {
    version,
    versions,
    files,
    request,
    corrupt: () => {
      corrupt = true;
    },
    fetch: async (url) =>
      new Response(corrupt ? Buffer.from("corrupt") : files.get(String(url))),
  };
}
async function isolated(run) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-mods-"));
  try {
    await run(root);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test("JAR inventory recognizes Fabric, Forge and embedded dependencies", () => {
  const embedded = fabric("fabric-api-base", "1.1.0");
  const outer = fabric(
    "fabric-api",
    "1.0.0",
    {},
    { "META-INF/jars/base.jar": embedded },
  );
  const m = inspectJar(outer, "api.jar");
  assert.deepEqual(m.modIds, ["fabric-api", "fabric-api-base"]);
  const f = inspectJar(forge("forge_mod", "2.5.0"), "forge.jar");
  assert.equal(f.name, "forge_mod");
  assert.equal(f.version, "2.5.0");
  assert.equal(f.records[0].depends.minecraft, "[1.20.1,1.21)");
  assert.equal(matchesRange("1.5.0", "[1.0,2.0)"), true);
  assert.equal(matchesRange("2.0.0", "[1.0,2.0)"), false);
  assert.equal(matchesRange("1.20.1", "[1.20.1,1.21)"), true);
  assert.equal(matchesRange("1.0.0", ">=2"), false);
});
test("installs required dependencies, updates only compatible stable releases, and restores previous files", async () =>
  isolated(async (root) => {
    const f = fixture();
    const original = globalThis.fetch;
    globalThis.fetch = f.fetch;
    try {
      const manager = createModManager({ request: f.request });
      await fs.mkdir(path.join(root, "config"));
      await fs.writeFile(
        path.join(root, "config/settings.json"),
        "keep settings",
      );
      await fs.mkdir(path.join(root, "saves/world"), { recursive: true });
      await fs.writeFile(
        path.join(root, "saves/world/level.dat"),
        "keep world",
      );
      const added = await manager.apply(root, instance, [
        { source: "modrinth", projectId: "example", versionId: "v1" },
      ]);
      assert.equal(added.installed.length, 2);
      let inventory = (await manager.list(root)).mods;
      assert.equal(inventory.length, 2);
      assert.ok(inventory.every((m) => m.source === "modrinth"));
      const checked = await manager.check(root, instance);
      assert.equal(checked.updates, 1);
      assert.equal(
        checked.mods.find((m) => m.projectId === "example").update.id,
        "v2",
      );
      await manager.update(root, instance, ["example-1.0.0.jar"]);
      await assert.rejects(
        fs.access(path.join(root, "mods/example-1.0.0.jar")),
      );
      await fs.access(path.join(root, "mods/example-2.0.0.jar"));
      assert.equal((await manager.check(root, instance)).updates, 0);
      await manager.restore(root);
      await fs.access(path.join(root, "mods/example-1.0.0.jar"));
      await assert.rejects(
        fs.access(path.join(root, "mods/example-2.0.0.jar")),
      );
      assert.equal(
        await fs.readFile(path.join(root, "config/settings.json"), "utf8"),
        "keep settings",
      );
      assert.equal(
        await fs.readFile(path.join(root, "saves/world/level.dat"), "utf8"),
        "keep world",
      );
    } finally {
      globalThis.fetch = original;
    }
  }));
test("a failed download or incompatible dependency leaves the installed set intact", async () =>
  isolated(async (root) => {
    const f = fixture();
    const original = globalThis.fetch;
    globalThis.fetch = f.fetch;
    try {
      const manager = createModManager({ request: f.request });
      await manager.apply(root, instance, [
        { source: "modrinth", projectId: "example", versionId: "v1" },
      ]);
      f.version("example", "baddependency", "4.0.0", "2026-04-01T00:00:00Z", {
        depends: { library: ">=3.0.0" },
        dependencies: [{ dependency_type: "required", project_id: "library" }],
      });
      await assert.rejects(
        manager.apply(root, instance, [
          {
            source: "modrinth",
            projectId: "example",
            versionId: "baddependency",
          },
        ]),
        /требуется library/,
      );
      f.corrupt();
      await assert.rejects(
        manager.apply(root, instance, [
          { source: "modrinth", projectId: "example", versionId: "v2" },
        ]),
        /Контрольная сумма/,
      );
      assert.deepEqual((await fs.readdir(path.join(root, "mods"))).sort(), [
        "example-1.0.0.jar",
        "library-1.0.0.jar",
      ]);
      assert.equal(
        (await fs.readdir(path.join(root, ".aurora-mods"))).some((n) =>
          n.startsWith("staging-"),
        ),
        false,
      );
    } finally {
      globalThis.fetch = original;
    }
  }));
test("local jars are identified by content, duplicates are blocked, and external edits stop restore", async () =>
  isolated(async (root) => {
    const f = fixture();
    const original = globalThis.fetch;
    globalThis.fetch = f.fetch;
    try {
      const manager = createModManager({ request: f.request });
      const bytes = f.files.get("https://cdn.modrinth.com/test/lib1.jar");
      await manager.importJar(root, instance, "my-renamed-library.jar", bytes);
      await assert.rejects(
        manager.importJar(root, instance, "duplicate.jar", bytes),
        /уже есть/,
      );
      await assert.rejects(
        manager.importJar(
          root,
          instance,
          "other-library.jar",
          fabric("library", "2.0.0"),
        ),
        /Дубликат/,
      );
      const check = await manager.check(root, instance);
      assert.equal(check.mods[0].projectId, "library");
      await fs.writeFile(
        path.join(root, "mods/my-renamed-library.jar"),
        fabric("library", "3.0.0"),
      );
      await assert.rejects(manager.restore(root), /менялись вручную/);
      await assert.rejects(
        manager.importJar(root, instance, "../outside.jar", bytes),
        /Недопустимое/,
      );
    } finally {
      globalThis.fetch = original;
    }
  }));
test("CurseForge installation and updates use the instance loader and required dependencies", async () =>
  isolated(async (root) => {
    const files = {
      101: forge("cfmain", "1.0.0"),
      102: forge("cfmain", "2.0.0"),
      201: forge("cflib", "1.0.0"),
    };
    const versions = Object.fromEntries(
      Object.entries(files).map(([id, data]) => [
        id,
        {
          id: Number(id),
          modId: Number(id) < 200 ? 100 : 200,
          fileName: (Number(id) < 200 ? "main-" : "lib-") + id + ".jar",
          displayName: "Version " + id,
          fileDate: Number(id) === 102 ? "2025-01-01" : "2024-01-01",
          releaseType: 1,
          gameVersions: ["1.20.1", "Forge"],
          dependencies:
            Number(id) < 200 ? [{ modId: 200, relationType: 3 }] : [],
          hashes: [{ algo: 1, value: hashes(data).sha1 }],
          downloadUrl: "https://media.forgecdn.net/" + id,
        },
      ]),
    );
    const request = async (url, key, options) => {
      assert.equal(key, "fixture-key");
      const u = new URL(url);
      const file = u.pathname.match(/\/mods\/(\d+)\/files\/(\d+)$/);
      if (file) return { data: versions[file[2]] };
      const list = u.pathname.match(/\/mods\/(\d+)\/files$/);
      if (list) {
        assert.equal(u.searchParams.get("gameVersion"), "1.20.1");
        assert.equal(u.searchParams.get("modLoaderType"), "1");
        return {
          data: Object.values(versions).filter(
            (v) => String(v.modId) === list[1],
          ),
          pagination: { totalCount: 3 },
        };
      }
      const project = u.pathname.match(/\/mods\/(\d+)$/);
      if (project)
        return {
          data: {
            id: Number(project[1]),
            name: "CF " + project[1],
            gameId: 432,
            classId: 6,
          },
        };
      throw new Error("Unexpected request " + url);
    };
    const original = globalThis.fetch;
    globalThis.fetch = async (url) =>
      new Response(files[new URL(String(url)).pathname.slice(1)]);
    try {
      const manager = createModManager({ request });
      const i = {
        minecraft: "1.20.1",
        loader: "Forge",
        loaderVersion: "47.4.0",
      };
      await manager.apply(
        root,
        i,
        [{ source: "curseforge", projectId: "100", versionId: "101" }],
        "fixture-key",
      );
      assert.equal((await manager.list(root)).mods.length, 2);
      const checked = await manager.check(root, i, "fixture-key");
      assert.equal(checked.updates, 1);
      await manager.update(root, i, ["main-101.jar"], "fixture-key");
      await fs.access(path.join(root, "mods/main-102.jar"));
      await assert.rejects(fs.access(path.join(root, "mods/main-101.jar")));
      const noKey = await manager.check(root, i, "");
      assert.ok(noKey.mods.every((m) => m.updateStatus === "error"));
    } finally {
      globalThis.fetch = original;
    }
  }));
test("an interrupted file replacement is recovered before the next inventory read", async () =>
  isolated(async (root) => {
    const old = fabric("example", "1.0.0");
    const next = fabric("example", "2.0.0");
    const backup = path.join(root, ".aurora-mods/backups/interrupted");
    await fs.mkdir(path.join(backup, "files"), { recursive: true });
    await fs.mkdir(path.join(root, "mods"));
    const beforeIndex = {
      version: 1,
      files: [{ filename: "old.jar", source: "local", ...hashes(old) }],
    };
    await writeModIndex(root, beforeIndex);
    await fs.writeFile(path.join(backup, "files/old.jar"), old);
    await fs.writeFile(path.join(root, "mods/new.jar"), next);
    await fs.writeFile(
      path.join(backup, "transaction.json"),
      JSON.stringify({
        beforeIndex,
        changes: [
          {
            filename: "old.jar",
            before: true,
            beforeSha512: hashes(old).sha512,
            after: null,
          },
          {
            filename: "new.jar",
            before: false,
            beforeSha512: null,
            after: hashes(next).sha512,
          },
        ],
      }),
    );
    await fs.writeFile(
      path.join(root, ".aurora-mods/pending.json"),
      JSON.stringify({ backup: "interrupted" }),
    );
    const result = await listMods(root);
    assert.equal(result.mods.length, 1);
    assert.equal(result.mods[0].filename, "old.jar");
    assert.equal(result.mods[0].sha512, hashes(old).sha512);
    await assert.rejects(fs.access(path.join(root, "mods/new.jar")));
    await assert.rejects(
      fs.access(path.join(root, ".aurora-mods/pending.json")),
    );
  }));
test("bulk updates commit together and one restore returns the entire previous set", async () =>
  isolated(async (root) => {
    const f = fixture();
    f.version("second", "second1", "1.0.0", "2024-01-01");
    f.version("second", "second2", "2.0.0", "2025-01-01");
    const original = globalThis.fetch;
    globalThis.fetch = f.fetch;
    try {
      const manager = createModManager({ request: f.request });
      await manager.apply(root, instance, [
        { source: "modrinth", projectId: "example", versionId: "v1" },
        { source: "modrinth", projectId: "second", versionId: "second1" },
      ]);
      const checked = await manager.check(root, instance);
      assert.equal(checked.updates, 2);
      await manager.update(
        root,
        instance,
        checked.mods.filter((m) => m.update).map((m) => m.filename),
      );
      assert.deepEqual(
        (await manager.list(root)).mods
          .filter((m) => m.projectId !== "library")
          .map((m) => m.version)
          .sort(),
        ["2.0.0", "2.0.0"],
      );
      await manager.restore(root);
      assert.deepEqual(
        (await manager.list(root)).mods
          .filter((m) => m.projectId !== "library")
          .map((m) => m.version)
          .sort(),
        ["1.0.0", "1.0.0"],
      );
    } finally {
      globalThis.fetch = original;
    }
  }));
test("reads released mod metadata with literal newlines and JSON5 syntax without changing the jar", () => {
  const zip = new Archive();
  zip.addFile(
    "fabric.mod.json",
    Buffer.from(
      '{\n// released metadata\n"id":"lenient_metadata","name":"Readable mod","version":"1.0.0","description":"first line\nsecond line",\n}',
    ),
  );
  const bytes = zip.toBuffer();
  const digest = hashes(bytes);
  const result = inspectJar(bytes, "released.jar");
  assert.equal(result.name, "Readable mod");
  assert.equal(result.description, "first line\nsecond line");
  assert.equal(result.records[0].id, "lenient_metadata");
  assert.deepEqual(hashes(bytes), digest);
});
test("shared embedded Fabric libraries are resolved without permitting duplicate top-level mods", () => {
  const first = inspectJar(
    fabric(
      "first",
      "1.0.0",
      {},
      { "META-INF/jars/base.jar": fabric("shared_base", "1.0.0") },
    ),
    "first.jar",
  );
  const second = inspectJar(
    fabric(
      "second",
      "1.0.0",
      { shared_base: ">=2.0.0" },
      { "META-INF/jars/base.jar": fabric("shared_base", "2.0.0") },
    ),
    "second.jar",
  );
  assert.doesNotThrow(() =>
    validateDependencies(
      [
        { ...first, filename: "first.jar" },
        { ...second, filename: "second.jar" },
      ],
      instance,
    ),
  );
  assert.throws(
    () =>
      validateDependencies(
        [
          { ...first, filename: "first.jar" },
          { ...first, filename: "duplicate.jar" },
        ],
        instance,
      ),
    /Дубликат мода first/,
  );
});

test("manual catalog installation ignores version requirements and downloads transitive dependencies with fallback versions", async () =>
  isolated(async (root) => {
    const f = fixture();
    f.version("leaf", "leaf", "1.0.0", "2026-01-01T00:00:00Z", {
      game: "1.20.1",
      depends: { minecraft: "1.20.1" },
    });
    f.version("bridge", "bridge", "1.0.0", "2026-01-01T00:00:00Z", {
      game: "1.20.1",
      depends: { leaf: ">=99.0.0" },
      dependencies: [{ dependency_type: "required", project_id: "leaf" }],
    });
    f.version("unchecked", "unchecked", "1.0.0", "2026-01-01T00:00:00Z", {
      game: "1.20.1",
      loader: "forge",
      depends: {
        minecraft: "1.20.1",
        fabricloader: ">=99.0.0",
        unknown_mod: ">=10.0.0",
      },
      dependencies: [{ dependency_type: "required", project_id: "bridge" }],
    });
    const manager = createModManager({
      request: f.request,
      fetchFile: async (url, file) => fs.writeFile(file, f.files.get(url)),
    });
    const result = await manager.apply(
      root,
      instance,
      [{ source: "modrinth", projectId: "unchecked", versionId: "unchecked" }],
      undefined,
      { unchecked: true },
    );
    assert.equal(result.installed.length, 3);
    assert.deepEqual((await fs.readdir(path.join(root, "mods"))).sort(), [
      "bridge-1.0.0.jar",
      "leaf-1.0.0.jar",
      "unchecked-1.0.0.jar",
    ]);
  }));

test("manual installation preserves an already installed dependency despite exact-version requirements", async () =>
  isolated(async (root) => {
    const f = fixture();
    f.version("library", "lib2", "2.0.0", "2026-01-01T00:00:00Z");
    f.version("exact", "exact", "1.0.0", "2026-01-02T00:00:00Z", {
      depends: { library: "=1.0.0" },
      dependencies: [
        {
          dependency_type: "required",
          project_id: "library",
          version_id: "lib1",
        },
      ],
    });
    const manager = createModManager({
      request: f.request,
      fetchFile: async (url, file) => fs.writeFile(file, f.files.get(url)),
    });
    await manager.apply(root, instance, [
      { source: "modrinth", projectId: "library", versionId: "lib2" },
    ]);
    await manager.apply(
      root,
      instance,
      [{ source: "modrinth", projectId: "exact", versionId: "exact" }],
      undefined,
      { unchecked: true },
    );
    assert.ok(
      (await fs.readdir(path.join(root, "mods"))).includes("library-2.0.0.jar"),
    );
    assert.ok(
      !(await fs.readdir(path.join(root, "mods"))).includes(
        "library-1.0.0.jar",
      ),
    );
  }));

test("local JAR import ignores missing dependencies and game ranges while retaining duplicate-file protection", async () =>
  isolated(async (root) => {
    const manager = createModManager();
    const data = fabric("local_unchecked", "1.0.0", {
      minecraft: "1.16.5",
      missing: ">=99.0.0",
    });
    await manager.importJar(root, instance, "local.jar", data);
    assert.equal((await listMods(root)).mods.length, 1);
    await assert.rejects(
      manager.importJar(root, instance, "copy.jar", data),
      /уже есть/,
    );
  }));
