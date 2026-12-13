import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
export const indexPath = (root) => path.join(root, ".aurora-mods.json");
export async function readModIndex(root) {
  try {
    const data = JSON.parse(await fs.readFile(indexPath(root), "utf8"));
    if (!Array.isArray(data.files)) throw new Error("Invalid mod index");
    return data;
  } catch (e) {
    if (e.code === "ENOENT") return { version: 1, files: [] };
    throw new Error("Не удалось прочитать индекс модов: " + e.message);
  }
}
export async function writeModIndex(root, data) {
  await fs.mkdir(root, { recursive: true });
  const temp = indexPath(root) + "." + crypto.randomUUID() + ".tmp";
  try {
    await fs.writeFile(temp, JSON.stringify({ ...data, version: 1 }, null, 2));
    await fs.rename(temp, indexPath(root));
  } finally {
    await fs.rm(temp, { force: true });
  }
}
export function modFilename(value) {
  if (
    typeof value !== "string" ||
    value !== path.basename(value) ||
    /[\\\0/:]/.test(value) ||
    !value.toLowerCase().endsWith(".jar") ||
    Buffer.byteLength(value) > 240
  )
    throw new Error("Недопустимое имя файла мода");
  return value;
}
