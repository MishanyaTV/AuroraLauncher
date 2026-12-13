// Real Modrinth pack synchronization in an isolated temporary library.
import fs from "node:fs/promises";
import { rmSync } from "node:fs";
import path from "node:path";
import os from "node:os";
const root = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-live-sync-"));
process.env.AURORA_DATA_DIR = root;
const { json, installPack, instanceDir } = await import("../server/engine.js");
const { createModrinthSync } = await import("../server/modrinth-sync.js");
const { createModManager } = await import("../server/mods.js");
const { default: Archive } = await import("../server/archive.js");
const { readModIndex } = await import("../server/mod-storage.js");
let keepPreview = false;
process.on("exit", () => rmSync(root, { recursive: true, force: true }));
try {
  const project = await json(
    "https://api.modrinth.com/v2/project/fabulously-optimized",
  );
  const versions = (
    await json(
      "https://api.modrinth.com/v2/project/" +
        project.id +
        "/version?game_versions=%5B%221.21.1%22%5D",
    )
  )
    .filter((v) => v.version_type === "release" && v.loaders.includes("fabric"))
    .sort(
      (a, b) => Date.parse(b.date_published) - Date.parse(a.date_published),
    );
  if (versions.length < 2)
    throw new Error("Need two stable compatible pack versions");
  const old = versions[1],
    target = versions[0],
    folder = instanceDir("smoke");
  console.log("Installing baseline:", old.name);
  const info = await installPack(
    { source: "modrinth" },
    old,
    folder,
    "",
    (done, total) => {
      if (done === total) console.log("Downloaded baseline files:", total);
    },
  );
  const instance = {
    id: "smoke",
    ...info,
    source: "modrinth",
    projectId: project.id,
    versionId: old.id,
  };
  const extra = new Archive();
  extra.addFile(
    "fabric.mod.json",
    Buffer.from(
      '{"schemaVersion":1,"id":"aurora_sync_personal_test","name":"Aurora Personal Test","version":"1.0.0"}',
    ),
  );
  await fs.writeFile(
    path.join(folder, "mods/aurora-personal-test.jar"),
    extra.toBuffer(),
  );
  await fs.writeFile(path.join(folder, "aurora-user-settings.txt"), "keep me");
  const sync = createModrinthSync();
  console.log("Recognition:", JSON.stringify(await sync.recognize(folder)));
  console.log("Comparing with:", target.name);
  const plan = await sync.preview(folder, instance, target.id);
  console.log(
    "Plan:",
    JSON.stringify({
      counts: plan.counts,
      loaderChange: plan.loaderChange,
      preserved: plan.preserved.length,
    }),
  );
  if (plan.counts.conflicts)
    throw new Error("Unexpected local conflict in pristine baseline");
  await sync.apply(folder, instance, plan.token);
  await fs.access(path.join(folder, "mods/aurora-personal-test.jar"));
  if ((await readModIndex(folder)).packSync.versionId !== target.id)
    throw new Error("Wrong linked version");
  await createModManager().restore(folder);
  if ((await readModIndex(folder)).profile.versionId !== old.id)
    throw new Error("Pack rollback failed");
  if (
    (await fs.readFile(
      path.join(folder, "aurora-user-settings.txt"),
      "utf8",
    )) !== "keep me"
  )
    throw new Error("User settings changed");
  console.log(
    "PASS: recognition, real modpack comparison, synchronization, personal-mod preservation and rollback.",
  );
  if (process.argv.includes("--preview")) {
    const { listMods } = await import("../server/mods.js");
    const mods = await listMods(folder);
    await fs.writeFile(
      path.join(root, "state.json"),
      JSON.stringify({
        instances: [
          {
            ...instance,
            name: "Fabulously Optimized",
            modCount: mods.mods.length,
            installedAt: new Date().toISOString(),
            playTime: 0,
          },
        ],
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
    process.env.PORT = "4174";
    keepPreview = true;
    await import("../server/index.js");
  }
} finally {
  if (!keepPreview) await fs.rm(root, { recursive: true, force: true });
}
