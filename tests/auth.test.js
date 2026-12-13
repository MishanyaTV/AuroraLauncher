import { test } from "node:test";
import assert from "node:assert/strict";
import { authFailure, createLoginFlow } from "../server/auth.js";

test("OAuth cancellation and MSMC object failures retain useful public errors", () => {
  assert.equal(authFailure("error.gui.closed").code, "AUTH_CANCELLED");
  const missing = authFailure({
    ts: "error.auth.minecraft.profile",
    response: { status: 404 },
  });
  assert.equal(missing.code, "MINECRAFT_LICENSE_REQUIRED");
  assert.ok(missing.message.includes("Java Edition"));
  assert.equal(
    authFailure({ ts: "error.auth.xsts.userNotFound" }).code,
    "XBOX_ACCOUNT_REQUIRED",
  );
  assert.equal(
    authFailure(new Error("getaddrinfo ENOTFOUND login.live.com")).code,
    "AUTH_NETWORK_ERROR",
  );
  assert.equal(
    authFailure({ ts: "error.auth.minecraft.login", response: { status: 500 } })
      .code,
    "AUTH_FAILED",
  );
});
test("closing an OAuth window releases the login lock and a retry can succeed", async () => {
  let rejectFirst;
  let calls = 0;
  const flow = createLoginFlow(() =>
    ++calls === 1
      ? new Promise((resolve, reject) => {
          rejectFirst = reject;
        })
      : Promise.resolve({ name: "TestPlayer" }),
  );
  const first = flow();
  await assert.rejects(flow(), { code: "AUTH_IN_PROGRESS" });
  assert.equal(calls, 1);
  rejectFirst("error.gui.closed");
  await assert.rejects(first, { code: "AUTH_CANCELLED" });
  assert.deepEqual(await flow(), { name: "TestPlayer" });
});
