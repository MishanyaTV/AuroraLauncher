// Temporary UI preview with a real mod. Its files are isolated from the user's library.
import fs from "node:fs/promises";
import { rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
const root = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-mods-preview-"));
process.env.AURORA_DATA_DIR = root;
process.env.PORT = "4174";
process.on("exit", () => rmSync(root, { recursive: true, force: true }));
const { json, instanceDir } = await import("../server/engine.js");
const { createModManager } = await import("../server/mods.js");
const { createProvider } = await import("../server/mod-providers.js");
const instance = {
  id: "preview-fabric",
  name: "Мой Fabric",
  minecraft: "1.21.1",
  loader: "Fabric",
  loaderVersion: "0.16.14",
  modCount: 1,
  source: "local",
  installedAt: new Date().toISOString(),
  playTime: 0,
};
const project = await json("https://api.modrinth.com/v2/project/lithium");
const versions = (
  await createProvider(instance).versions("modrinth", project.id)
).filter((v) => v.version_type === "release");
await createModManager().apply(instanceDir(instance.id), instance, [
  { source: "modrinth", projectId: project.id, versionId: versions.at(-1).id },
]);
await fs.writeFile(
  path.join(root, "state.json"),
  JSON.stringify({
    instances: [instance],
    servers: [],
    settings: {
      memory: 4096,
      javaPath: "java",
      username: "AuroraPlayer",
      autoServers: true,
      globalServers: [],
      curseforgeKey: "",
    },
  }),
);
await import("../server/index.js");
