import fs from "node:fs/promises";
import path from "node:path";
import { readModIndex } from "./mod-storage.js";
import { verifyHash } from "./utils.js";
export async function readPackContext(root) {
  const index = await readModIndex(root);
  const synced = index.packSync;
  if (synced) {
    if (!/^[a-f0-9]{64}\.mrpack$/.test(synced.archiveFile))
      throw new Error("Недопустимый путь архива синхронизации.");
    const archivePath = path.join(
      root,
      ".aurora-mods",
      "packs",
      synced.archiveFile,
    );
    verifyHash(await fs.readFile(archivePath), synced.archiveHashes);
    return { manifest: synced.manifest, archivePath };
  }
  return {
    manifest: JSON.parse(
      await fs.readFile(path.join(root, ".modrinth-manifest.json"), "utf8"),
    ),
    archivePath: path.join(root, ".pack.zip"),
  };
}
