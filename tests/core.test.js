import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  safePath,
  verifyHash,
  validAddress,
  loaderOf,
} from "../server/utils.js";
test("archive files cannot escape an instance directory", () => {
  for (const name of [
    "../secret",
    "/etc/passwd",
    "mods/../../secret",
    "C:\\Windows\\x",
    "mods\\evil",
    "\0",
  ])
    assert.throws(() => safePath("/tmp/instance", name));
  assert.equal(
    safePath("/tmp/instance", "mods/iris.jar"),
    "/tmp/instance/mods/iris.jar",
  );
});
test("download integrity is checked before writing", () => {
  const data = Buffer.from("minecraft");
  verifyHash(data, {
    sha512: crypto.createHash("sha512").update(data).digest("hex"),
  });
  assert.throws(() => verifyHash(data, { sha1: "bad" }));
});
test("server addresses accept hostnames and ports but reject commands", () => {
  for (const s of [
    "localhost",
    "play.example.com",
    "127.0.0.1:25565",
    "[::1]:25565",
  ])
    assert.equal(validAddress(s), true, s);
  for (const s of [
    "http://example.com",
    "bad host",
    "host:99999",
    "host\nstop",
    "host:0",
    "[::1]:99999",
    "[aa]",
    "",
  ])
    assert.equal(validAddress(s), false, s);
});
test("loader metadata selects the correct runtime", () => {
  assert.deepEqual(
    loaderOf({ minecraft: "1.21.1", "fabric-loader": "0.16.0" }),
    { loader: "Fabric", loaderVersion: "0.16.0" },
  );
  assert.equal(loaderOf({ forge: "47.1.0" }).loader, "Forge");
  assert.equal(loaderOf({ neoforge: "21.1.0" }).loader, "NeoForge");
  assert.equal(loaderOf({}).loader, "Vanilla");
});
