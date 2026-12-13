import path from "node:path";
import crypto from "node:crypto";
import { isIP } from "node:net";
export function safePath(root, relative) {
  if (
    typeof relative !== "string" ||
    relative.includes("\\") ||
    relative.includes("\0") ||
    /^[A-Za-z]:/.test(relative)
  )
    throw new Error("Недопустимый путь в архиве");
  const target = path.resolve(root, relative);
  if (
    target !== path.resolve(root) &&
    !target.startsWith(path.resolve(root) + path.sep)
  )
    throw new Error("Архив содержит небезопасный путь");
  return target;
}
export function verifyHash(data, hashes = {}) {
  const algo = hashes.sha512 ? "sha512" : hashes.sha1 ? "sha1" : null;
  if (
    algo &&
    crypto.createHash(algo).update(data).digest("hex") !== hashes[algo]
  )
    throw new Error("Контрольная сумма файла не совпадает");
}
export function validAddress(value) {
  if (typeof value !== "string" || value.length > 253) return false;
  const match = value.match(
    /^(\[[a-fA-F0-9:]+\]|[a-zA-Z0-9._-]+)(?::([0-9]{1,5}))?$/,
  );
  if (!match || (match[1].startsWith("[") && isIP(match[1].slice(1, -1)) !== 6))
    return false;
  return !match[2] || (Number(match[2]) >= 1 && Number(match[2]) <= 65535);
}
export function loaderOf(deps) {
  const key = ["fabric-loader", "quilt-loader", "neoforge", "forge"].find(
    (k) => deps[k],
  );
  return {
    loader:
      key === "fabric-loader"
        ? "Fabric"
        : key === "quilt-loader"
          ? "Quilt"
          : key === "neoforge"
            ? "NeoForge"
            : key === "forge"
              ? "Forge"
              : "Vanilla",
    loaderVersion: key ? deps[key] : null,
  };
}
