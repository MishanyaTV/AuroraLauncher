import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
const root = path.resolve(import.meta.dirname, "..");
const svg = await fs.readFile(path.join(root, "assets/icon.svg"));
await sharp(svg).png().toFile(path.join(root, "assets/icon.png"));
// ICNS is a container of PNG representations. No external conversion tool is required.
const variants = [
  ["icp4", 16],
  ["icp5", 32],
  ["icp6", 64],
  ["ic07", 128],
  ["ic08", 256],
  ["ic09", 512],
  ["ic10", 1024],
  ["ic11", 32],
  ["ic12", 64],
  ["ic13", 256],
  ["ic14", 512],
];
const chunks = [];
for (const [type, size] of variants) {
  const png = await sharp(svg).resize(size, size).png().toBuffer();
  const header = Buffer.alloc(8);
  header.write(type);
  header.writeUInt32BE(png.length + 8, 4);
  chunks.push(header, png);
}
const header = Buffer.alloc(8);
header.write("icns");
header.writeUInt32BE(8 + chunks.reduce((n, b) => n + b.length, 0), 4);
await fs.writeFile(
  path.join(root, "assets/icon.icns"),
  Buffer.concat([header, ...chunks]),
);
await sharp(svg)
  .resize(64, 64)
  .png()
  .toFile(path.join(root, "public/favicon.png"));
console.log("AuroraLauncher icons: SVG, PNG, ICNS, favicon");
