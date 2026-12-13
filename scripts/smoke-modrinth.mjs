// Optional online check. Downloads a real small modpack into a temporary directory.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
const temp = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-live-"));
process.env.AURORA_DATA_DIR = temp;
const { json, installPack, instanceDir } = await import("../server/engine.js");
try {
  const versions = await json(
    "https://api.modrinth.com/v2/project/fabulously-optimized/version?game_versions=%5B%221.21.1%22%5D",
  );
  const version =
    versions.find((v) => v.version_type === "release") || versions[0];
  if (!version) throw new Error("No compatible test pack found");
  console.log("Installing real Modrinth pack:", version.name);
  const result = await installPack(
    { source: "modrinth" },
    version,
    instanceDir("smoke"),
    "",
    (done, total, file) => {
      if (done === 1 || done === total || done % 10 === 0)
        console.log(`${done}/${total} ${file}`);
    },
  );
  if (result.minecraft !== "1.21.1" || result.modCount < 1)
    throw new Error("Unexpected installed metadata");
  await fs.access(path.join(instanceDir("smoke"), "mods"));
  console.log("PASS:", JSON.stringify(result));
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
