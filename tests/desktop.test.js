import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { javaExecutable } from "../server/java.js";
import runtime from "../electron/runtime.cjs";

test("Finder launch resolves Java without requiring an interactive shell", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-java-"));
  const previousHome = process.env.JAVA_HOME;
  const previousDetected = process.env.AURORA_JAVA_PATH;
  try {
    const java = path.join(dir, "bin/java");
    await fs.mkdir(path.dirname(java));
    await fs.writeFile(java, "#!/bin/sh\nexit 0\n", { mode: 0o700 });
    process.env.JAVA_HOME = dir;
    assert.equal(await runtime.findJava(), java);
    process.env.AURORA_JAVA_PATH = java;
    assert.equal(javaExecutable("java"), java);
    assert.equal(javaExecutable(""), java);
    assert.equal(javaExecutable("/my/custom/java"), "/my/custom/java");
  } finally {
    if (previousHome === undefined) delete process.env.JAVA_HOME;
    else process.env.JAVA_HOME = previousHome;
    if (previousDetected === undefined) delete process.env.AURORA_JAVA_PATH;
    else process.env.AURORA_JAVA_PATH = previousDetected;
    await fs.rm(dir, { recursive: true, force: true });
  }
});
test("app icon has a valid ICNS container and full-resolution representation", async () => {
  const data = await fs.readFile(
    new URL("../assets/icon.icns", import.meta.url),
  );
  assert.equal(data.toString("ascii", 0, 4), "icns");
  assert.equal(data.readUInt32BE(4), data.length);
  let offset = 8,
    found = false;
  while (offset < data.length) {
    const size = data.readUInt32BE(offset + 4);
    assert.ok(size > 8 && offset + size <= data.length);
    if (data.toString("ascii", offset, offset + 4) === "ic10") found = true;
    offset += size;
  }
  assert.equal(offset, data.length);
  assert.equal(found, true);
});
