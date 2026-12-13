import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
const { createUpdateService, manualDownload } = createRequire(import.meta.url)(
  "../electron/update-service.cjs",
);
function fixture(extra = {}) {
  const updater = new EventEmitter();
  let installs = 0,
    downloads = 0,
    prepares = 0;
  updater.checkForUpdates = async () =>
    updater.emit("update-available", { version: "0.1.6" });
  updater.downloadUpdate = async () => {
    downloads++;
    updater.emit("download-progress", { percent: 55 });
    updater.emit("update-downloaded", { version: "0.1.6" });
  };
  updater.quitAndInstall = () => {
    installs++;
  };
  const service = createUpdateService({
    version: "0.1.5",
    packaged: true,
    platform: "win32",
    arch: "x64",
    native: true,
    updater,
    beforeInstall: async () => {
      prepares++;
    },
    ...extra,
  });
  return {
    service,
    updater,
    installs: () => installs,
    downloads: () => downloads,
    prepares: () => prepares,
  };
}
test("native updater checks, downloads and only installs on explicit action when idle", async () => {
  let canInstall = false;
  const f = fixture({ canInstall: () => canInstall });
  assert.equal(f.updater.autoInstallOnAppQuit, false);
  await f.service.check();
  assert.equal(f.service.get().status, "ready");
  assert.equal(f.downloads(), 1);
  assert.equal(f.installs(), 0);
  await assert.rejects(f.service.install(), /закройте Minecraft/);
  assert.equal(f.prepares(), 0);
  canInstall = true;
  await f.service.install();
  assert.equal(f.prepares(), 1);
  assert.equal(f.installs(), 1);
});
test("disabled automatic download and failed checks remain retryable without installs", async () => {
  const f = fixture({ automatic: false });
  await f.service.check();
  assert.equal(f.service.get().status, "available");
  assert.equal(f.downloads(), 0);
  f.updater.downloadUpdate = async () => {
    throw Error("network");
  };
  await f.service.download();
  assert.equal(f.service.get().status, "error");
  assert.equal(f.installs(), 0);
  f.updater.checkForUpdates = async () =>
    f.updater.emit("update-not-available", {});
  await f.service.check();
  assert.equal(f.service.get().status, "current");
  let saved;
  const g = fixture({
    savePreferences: async (value) => {
      saved = value;
    },
  });
  await g.service.preferences(false);
  assert.equal(saved, false);
  assert.equal(g.service.get().automatic, false);
  await assert.rejects(g.service.preferences("true"));
});
test("manual distribution checks stable releases and opens the correct portable download", async () => {
  const asset =
    "https://github.com/MishanyaTV/AuroraLauncher/releases/download/v0.1.6/AuroraLauncher-0.1.6-windows-portable-x64.exe";
  let opened;
  const release = {
    tag_name: "v0.1.6",
    assets: [
      {
        name: "AuroraLauncher-0.1.6-windows-portable-x64.exe",
        browser_download_url: asset,
      },
    ],
  };
  const f = fixture({
    native: false,
    portable: true,
    fetchRelease: async () => release,
    openExternal: async (url) => {
      opened = url;
    },
  });
  await f.service.check();
  assert.equal(f.service.get().status, "available");
  assert.equal(f.downloads(), 0);
  await f.service.download();
  assert.equal(opened, asset);
  assert.equal(f.installs(), 0);
  release.prerelease = true;
  await f.service.check();
  assert.equal(f.service.get().status, "error");
  assert.throws(
    () =>
      manualDownload(
        {
          assets: [
            {
              name: "x-windows-portable-x64.exe",
              browser_download_url: "https://evil.example/x",
            },
          ],
        },
        "win32",
        "x64",
        true,
      ),
    /Недопустимый/,
  );
});
test("checks are serialized, old versions never download, development mode never contacts releases", async () => {
  const f = fixture();
  let done,
    count = 0;
  f.updater.checkForUpdates = () => {
    count++;
    return new Promise((resolve) => {
      done = () => {
        f.updater.emit("update-available", { version: "0.1.4" });
        resolve();
      };
    });
  };
  const pending = f.service.check();
  await f.service.check();
  assert.equal(count, 1);
  done();
  await pending;
  assert.equal(f.service.get().status, "current");
  assert.equal(f.downloads(), 0);
  const dev = fixture({ packaged: false });
  await dev.service.check();
  assert.equal(dev.service.get().status, "development");
});

test("update IPC rejects other frames and persists preferences outside renderer state", async (t) => {
  const fs = await import("node:fs/promises"),
    os = await import("node:os"),
    path = await import("node:path");
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), "aurora-update-ipc-"));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const app = new EventEmitter();
  app.isPackaged = false;
  app.getVersion = () => "0.1.5";
  app.getPath = () => folder;
  const handlers = new Map(),
    webContents = { send() {} };
  const { setupUpdates } = createRequire(import.meta.url)(
    "../electron/updates.cjs",
  );
  await setupUpdates({
    app,
    ipcMain: { handle: (name, fn) => handlers.set(name, fn) },
    shell: { openExternal: () => {} },
    window: { webContents, isDestroyed: () => false },
    origin: "http://127.0.0.1:1234",
  });
  t.after(() => app.emit("will-quit"));
  const valid = {
    sender: webContents,
    senderFrame: { url: "http://127.0.0.1:1234/" },
  };
  assert.equal(
    (await handlers.get("aurora-updates:state")(valid)).status,
    "development",
  );
  await assert.rejects(
    handlers.get("aurora-updates:check")({
      ...valid,
      senderFrame: { url: "https://evil.example/" },
    }),
    /Недопустимый/,
  );
  await assert.rejects(
    handlers.get("aurora-updates:install")({ ...valid, sender: {} }),
    /Недопустимый/,
  );
  await handlers.get("aurora-updates:preferences")(valid, false);
  assert.equal(
    JSON.parse(
      await fs.readFile(path.join(folder, "updater-preferences.json"), "utf8"),
    ).automatic,
    false,
  );
});
