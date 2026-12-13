import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createContentManager } from "../server/content.js";
const instance = { minecraft: "1.21.1", loader: "Vanilla" };
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-content-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const bytes = Buffer.from("fixture ZIP bytes"),
    hashes = {
      sha512: crypto.createHash("sha512").update(bytes).digest("hex"),
    };
  const p = { id: "pack", title: "Pack", project_type: "resourcepack" },
    dep = { id: "dep", title: "Dependency", project_type: "resourcepack" };
  const v = {
    id: "v1",
    project_id: "pack",
    game_versions: ["1.21.1"],
    loaders: ["minecraft"],
    version_number: "1.0",
    version_type: "release",
    files: [
      {
        primary: true,
        filename: "Pack.zip",
        url: "https://cdn.modrinth.com/pack",
        hashes,
      },
    ],
    dependencies: [
      { dependency_type: "required", project_id: "dep", version_id: "d1" },
    ],
  };
  const d = {
    ...v,
    id: "d1",
    project_id: "dep",
    dependencies: [],
    files: [{ ...v.files[0], filename: "Dependency.zip" }],
  };
  const calls = [];
  const request = async (url) => {
    calls.push(url);
    const u = new URL(url),
      r = u.pathname.replace("/v2", "");
    if (r === "/search")
      return { total_hits: 1, hits: [{ project_id: "pack", title: "Pack" }] };
    if (r === "/project/pack") return p;
    if (r === "/project/dep") return dep;
    if (r === "/version/v1") return v;
    if (r === "/version/d1") return d;
    if (r === "/project/pack/version") return [v];
    if (r === "/project/dep/version") return [d];
    throw Error(url);
  };
  let corrupt = false;
  const manager = createContentManager({
    request,
    fetchFile: async (url, file) =>
      fs.writeFile(file, corrupt ? Buffer.from("wrong") : bytes),
  });
  return {
    root,
    manager,
    v,
    d,
    p,
    dep,
    bytes,
    calls,
    request,
    corrupt: () => (corrupt = true),
  };
}
test("resource packs work on Vanilla, required packs install together, repeated installs preserve files", async (t) => {
  const f = await fixture(t);
  await f.manager.catalog(instance, { type: "resourcepack" });
  const facets = JSON.parse(new URL(f.calls[0]).searchParams.get("facets"));
  assert.deepEqual(facets, [
    ["project_type:resourcepack"],
    ["versions:1.21.1"],
  ]);
  assert.equal(
    (await f.manager.versions(instance, { projectId: "pack" })).length,
    1,
  );
  const result = await f.manager.install(f.root, instance, {
    projectId: "pack",
    versionId: "v1",
  });
  assert.equal(result.installed.length, 2);
  assert.equal((await f.manager.list(f.root)).length, 2);
  assert.equal(
    (
      await f.manager.install(f.root, instance, {
        projectId: "pack",
        versionId: "v1",
      })
    ).alreadyInstalled,
    true,
  );
  assert.deepEqual(
    await fs.readFile(path.join(f.root, "resourcepacks/Pack.zip")),
    f.bytes,
  );
  await assert.rejects(fs.access(path.join(f.root, "shaderpacks/Pack.zip")));
});
test("shader installs enforce renderer, game version, type and version ownership", async (t) => {
  const f = await fixture(t);
  f.p.project_type = "shader";
  f.v.loaders = ["iris"];
  f.v.dependencies = [];
  await f.manager.install(f.root, instance, {
    type: "shader",
    loader: "iris",
    projectId: "pack",
    versionId: "v1",
  });
  assert.equal((await f.manager.list(f.root, { type: "shader" })).length, 1);
  await assert.rejects(
    f.manager.install(f.root, instance, {
      type: "shader",
      loader: "optifine",
      projectId: "pack",
      versionId: "v1",
    }),
    /несовместима/,
  );
  await assert.rejects(
    f.manager.install(
      f.root,
      { ...instance, minecraft: "1.20.1" },
      { type: "shader", loader: "iris", projectId: "pack", versionId: "v1" },
    ),
    /несовместима/,
  );
  await assert.rejects(
    f.manager.install(f.root, instance, { projectId: "pack", versionId: "v1" }),
    /Тип проекта/,
  );
  f.v.project_id = "other";
  await assert.rejects(
    f.manager.install(f.root, instance, {
      type: "shader",
      projectId: "pack",
      versionId: "v1",
    }),
    /несовместима/,
  );
});
test("failed integrity and unsafe filenames leave user files unchanged", async (t) => {
  const f = await fixture(t);
  await fs.mkdir(path.join(f.root, "resourcepacks"));
  const personal = path.join(f.root, "resourcepacks/Personal.zip");
  await fs.writeFile(personal, "personal");
  f.corrupt();
  await assert.rejects(
    f.manager.install(f.root, instance, { projectId: "pack", versionId: "v1" }),
    /Контрольная/,
  );
  assert.deepEqual(await fs.readdir(path.join(f.root, "resourcepacks")), [
    "Personal.zip",
  ]);
  assert.equal(await fs.readFile(personal, "utf8"), "personal");
  f.v.files[0].filename = "../escape.zip";
  await assert.rejects(
    f.manager.install(f.root, instance, { projectId: "pack", versionId: "v1" }),
    /Небезопасное/,
  );
  await assert.rejects(
    f.manager.list(f.root, { type: "../../worlds" }),
    /Выберите/,
  );
});
test("colliding files and symlink destinations cannot be overwritten", async (t) => {
  const f = await fixture(t);
  const folder = path.join(f.root, "resourcepacks");
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, "Pack.zip"), "custom");
  await assert.rejects(
    f.manager.install(f.root, instance, { projectId: "pack", versionId: "v1" }),
    /другим содержимым/,
  );
  assert.deepEqual(await fs.readdir(folder), ["Pack.zip"]);
  const target = path.join(f.root, "other");
  await fs.mkdir(target);
  await fs.symlink(target, path.join(f.root, "shaderpacks"));
  await assert.rejects(
    f.manager.list(f.root, { type: "shader" }),
    /символической/,
  );
});

test("a file added during downloading is preserved and other newly copied dependencies roll back", async (t) => {
  const f = await fixture(t);
  let downloads = 0;
  const manager = createContentManager({
    request: f.request,
    fetchFile: async (url, file) => {
      await fs.writeFile(file, f.bytes);
      if (++downloads === 2)
        await fs.writeFile(
          path.join(f.root, "resourcepacks/Pack.zip"),
          "external change",
        );
    },
  });
  await assert.rejects(
    manager.install(f.root, instance, { projectId: "pack", versionId: "v1" }),
    { code: "EEXIST" },
  );
  assert.deepEqual(await fs.readdir(path.join(f.root, "resourcepacks")), [
    "Pack.zip",
  ]);
  assert.equal(
    await fs.readFile(path.join(f.root, "resourcepacks/Pack.zip"), "utf8"),
    "external change",
  );
});
