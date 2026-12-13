import fs from "node:fs";
import { unzipSync, zipSync } from "fflate";
const MAX_ENTRY = 256 * 1024 * 1024;
const MAX_TOTAL = 1024 * 1024 * 1024;
export default class Archive {
  constructor(input, options = {}) {
    this.files = {};
    if (!input) return;
    const data = typeof input === "string" ? fs.readFileSync(input) : input;
    if (data.length > 512 * 1024 * 1024)
      throw new Error("Архив слишком большой");
    let total = 0,
      count = 0;
    this.files = unzipSync(data, {
      filter: (entry) => {
        total += entry.originalSize;
        if (
          ++count > 50000 ||
          entry.originalSize > MAX_ENTRY ||
          total > MAX_TOTAL ||
          (entry.originalSize > 10485760 &&
            entry.originalSize > entry.size * 1000)
        )
          throw new Error("Архив превышает допустимый размер распаковки");
        return options.filter
          ? options.filter(entry.name)
          : !options.entries || options.entries.includes(entry.name);
      },
    });
  }
  getEntries() {
    return Object.entries(this.files).map(([entryName, data]) => ({
      entryName,
      isDirectory: entryName.endsWith("/"),
      attr: 0,
      getData: () => Buffer.from(data),
    }));
  }
  getEntry(name) {
    return this.getEntries().find((e) => e.entryName === name);
  }
  addFile(name, data) {
    this.files[name] = data;
  }
  toBuffer() {
    return Buffer.from(zipSync(this.files));
  }
}
