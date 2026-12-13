// Optional live integration check. Never touches the user's installed instances.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { json } from "../server/engine.js";
import { createModManager } from "../server/mods.js";
import { createProvider } from "../server/mod-providers.js";
const root = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-live-mods-"));
const instance = {
  minecraft: "1.21.1",
  loader: "Fabric",
  loaderVersion: "0.16.14",
};
try {
  const project = await json("https://api.modrinth.com/v2/project/lithium");
  const manager = createModManager();
  const provider = createProvider(instance);
  const versions = (await provider.versions("modrinth", project.id)).filter(
    (v) => v.version_type === "release",
  );
  if (versions.length < 2)
    throw new Error("Need two compatible releases to verify an update");
  const old = versions.at(-1);
  console.log("Installing Lithium:", old.version_number);
  await manager.apply(root, instance, [
    { source: "modrinth", projectId: project.id, versionId: old.id },
  ]);
  const inventory = await manager.list(root);
  console.log(
    "Inventory:",
    inventory.mods.map((m) => m.name + " " + m.version).join(", "),
  );
  const checked = await manager.check(root, instance);
  const mod = checked.mods.find((m) => m.projectId === project.id);
  if (!mod?.update) throw new Error("Expected a real compatible update");
  console.log("Updating Lithium to:", mod.update.name);
  await manager.update(root, instance, [mod.filename]);
  const updated = await manager.list(root);
  if (
    updated.mods.find((m) => m.projectId === project.id)?.versionId !==
    mod.update.id
  )
    throw new Error("Wrong updated version");
  await manager.restore(root);
  if (
    (await manager.list(root)).mods.find((m) => m.projectId === project.id)
      ?.versionId !== old.id
  )
    throw new Error("Restore failed");
  console.log(
    "PASS: real download, inventory, compatible update, and restore.",
  );
} finally {
  await fs.rm(root, { recursive: true, force: true });
}
