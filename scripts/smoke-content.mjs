import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
const root = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-live-content-"));
process.env.AURORA_DATA_DIR = root;
const { createContentManager } = await import("../server/content.js");
const manager = createContentManager(),
  instance = { minecraft: "1.21.1", loader: "Vanilla" };
try {
  for (const [type, q, loader] of [
    ["resourcepack", "Faithful", "iris"],
    ["shader", "Complementary", "iris"],
  ]) {
    const result = await manager.catalog(instance, { type, q, loader });
    if (!result.hits.length) throw Error("No live results for " + type);
    const p = result.hits[0],
      versions = await manager.versions(instance, {
        type,
        projectId: p.id,
        loader,
      }),
      v = versions.find((v) => v.release) || versions[0];
    if (!v) throw Error("No compatible versions");
    const installed = await manager.install(root, instance, {
      type,
      loader,
      projectId: p.id,
      versionId: v.id,
    });
    console.log(type, p.name, v.name, JSON.stringify(installed));
    if (!(await manager.list(root, { type })).length)
      throw Error("Missing installed content");
  }
  console.log(
    "PASS: real Modrinth resource pack and shader downloads, hashes and destination folders",
  );
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
