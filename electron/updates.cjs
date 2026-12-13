const fs = require("node:fs/promises");
const path = require("node:path");
const { createUpdateService } = require("./update-service.cjs");
async function setupUpdates({
  app,
  ipcMain,
  shell,
  window,
  origin,
  canInstall,
  beforeInstall,
}) {
  const prefsFile = path.join(
    app.getPath("userData"),
    "updater-preferences.json",
  );
  let automatic = true;
  try {
    automatic =
      JSON.parse(await fs.readFile(prefsFile, "utf8")).automatic !== false;
  } catch {}
  const portable = !!process.env.PORTABLE_EXECUTABLE_DIR;
  // Ad-hoc macOS signatures cannot use Squirrel.Mac's same-Team-ID verification.
  const native =
    app.isPackaged &&
    ((process.platform === "win32" && !portable) ||
      (process.platform === "linux" && !!process.env.APPIMAGE));
  const service = createUpdateService({
    version: app.getVersion(),
    packaged: app.isPackaged,
    platform: process.platform,
    arch: process.arch,
    portable,
    native,
    updater: native ? require("electron-updater").autoUpdater : null,
    fetchRelease: async () => {
      const r = await fetch(
        "https://api.github.com/repos/MishanyaTV/AuroraLauncher/releases/latest",
        {
          headers: {
            "User-Agent": "AuroraLauncher/" + app.getVersion(),
            Accept: "application/vnd.github+json",
          },
          signal: AbortSignal.timeout(30000),
        },
      );
      if (!r.ok)
        throw Error("Не удалось проверить обновления: HTTP " + r.status);
      return r.json();
    },
    openExternal: (url) => shell.openExternal(url),
    canInstall,
    beforeInstall,
    automatic,
    savePreferences: async (value) => {
      await fs.writeFile(
        prefsFile + ".tmp",
        JSON.stringify({ automatic: value }),
        { mode: 0o600 },
      );
      await fs.rename(prefsFile + ".tmp", prefsFile);
    },
  });
  const methods = {
    state: service.get,
    check: service.check,
    download: service.download,
    install: service.install,
    preferences: service.preferences,
  };
  for (const [name, fn] of Object.entries(methods))
    ipcMain.handle("aurora-updates:" + name, async (event, value) => {
      if (
        event.sender !== window.webContents ||
        event.senderFrame?.url !== origin + "/"
      )
        throw Error("Недопустимый источник запроса.");
      return fn(value);
    });
  service.on((state) => {
    if (!window.isDestroyed())
      window.webContents.send("aurora-updates:status", state);
  });
  const first = setTimeout(() => {
    if (service.get().automatic) service.check();
  }, 12000);
  const interval = setInterval(
    () => {
      if (service.get().automatic) service.check();
    },
    4 * 60 * 60 * 1000,
  );
  first.unref();
  interval.unref();
  app.on("will-quit", () => {
    clearTimeout(first);
    clearInterval(interval);
  });
  return service;
}
module.exports = { setupUpdates };
