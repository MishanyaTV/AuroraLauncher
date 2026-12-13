const { EventEmitter } = require("node:events");
const semver = require("semver");
const RELEASES = "https://github.com/MishanyaTV/AuroraLauncher/releases";
function manualDownload(release, platform, arch, portable) {
  const suffix =
    platform === "darwin"
      ? `-mac-${arch}.dmg`
      : platform === "win32"
        ? `-windows-portable-${arch}.exe`
        : `-linux-${arch}.tar.gz`;
  const asset = release.assets?.find((a) => a.name?.endsWith(suffix));
  if (!asset)
    return release.html_url === `${RELEASES}/tag/${release.tag_name}`
      ? release.html_url
      : RELEASES + "/latest";
  const url = new URL(asset.browser_download_url);
  if (
    url.origin !== "https://github.com" ||
    !url.pathname.startsWith("/MishanyaTV/AuroraLauncher/releases/download/")
  )
    throw Error("Недопустимый адрес обновления.");
  return url.href;
}
function createUpdateService({
  version,
  packaged,
  platform,
  arch,
  portable = false,
  native = false,
  updater,
  fetchRelease,
  openExternal,
  canInstall = () => true,
  beforeInstall = async () => {},
  automatic = true,
  savePreferences = async () => {},
}) {
  const events = new EventEmitter();
  let active = false;
  let state = {
    version,
    status: packaged ? "idle" : "development",
    automatic,
    native,
    portable,
    platform,
    availableVersion: null,
    percent: 0,
    error: "",
    url: RELEASES + "/latest",
  };
  const get = () => ({ ...state });
  const set = (patch) => {
    state = { ...state, ...patch };
    events.emit("status", get());
  };
  const failure = (e) =>
    set({ status: "error", error: e?.message || String(e) });
  if (native) {
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.on("update-available", (info) => {
      if (semver.valid(info.version) && semver.gt(info.version, version))
        set({
          status: "available",
          availableVersion: info.version,
          error: "",
          percent: 0,
        });
      else set({ status: "current" });
    });
    updater.on("update-not-available", () =>
      set({ status: "current", availableVersion: null, error: "" }),
    );
    updater.on("download-progress", (p) =>
      set({
        status: "downloading",
        percent: Math.min(100, Math.max(0, Number(p.percent) || 0)),
      }),
    );
    updater.on("update-downloaded", (info) =>
      set({
        status: "ready",
        availableVersion: info.version,
        percent: 100,
        error: "",
      }),
    );
    updater.on("error", failure);
  }
  async function download() {
    if (
      !packaged ||
      active ||
      !["available", "error"].includes(state.status) ||
      !state.availableVersion
    )
      return get();
    if (!native) {
      await openExternal(state.url);
      return get();
    }
    active = true;
    set({ status: "downloading", error: "", percent: 0 });
    try {
      await updater.downloadUpdate();
    } catch (e) {
      failure(e);
    } finally {
      active = false;
    }
    return get();
  }
  async function check() {
    if (
      !packaged ||
      active ||
      ["downloading", "ready", "installing"].includes(state.status)
    )
      return get();
    active = true;
    set({ status: "checking", error: "" });
    try {
      if (native) await updater.checkForUpdates();
      else {
        const release = await fetchRelease();
        const latest = semver.valid(
          String(release.tag_name || "").replace(/^v/, ""),
        );
        if (!latest || release.draft || release.prerelease)
          throw Error("Источник не содержит стабильной версии.");
        if (semver.gt(latest, version))
          set({
            status: "available",
            availableVersion: latest,
            url: manualDownload(release, platform, arch, portable),
            percent: 0,
          });
        else set({ status: "current", availableVersion: null });
      }
    } catch (e) {
      failure(e);
    } finally {
      active = false;
    }
    if (native && state.automatic && state.status === "available")
      await download();
    return get();
  }
  async function install() {
    if (!native || state.status !== "ready" || active) return get();
    if (!canInstall())
      throw Error(
        "Сначала закройте Minecraft, остановите серверы и дождитесь завершения загрузок.",
      );
    active = true;
    try {
      await beforeInstall();
      set({ status: "installing" });
      updater.quitAndInstall(false, true);
    } catch (e) {
      failure(e);
    } finally {
      active = false;
    }
    return get();
  }
  async function preferences(value) {
    if (typeof value !== "boolean")
      throw Error("Недопустимая настройка обновлений.");
    await savePreferences(value);
    set({ automatic: value });
    return get();
  }
  return {
    get,
    check,
    download,
    install,
    preferences,
    on: (fn) => {
      events.on("status", fn);
      return () => events.off("status", fn);
    },
  };
}
module.exports = { createUpdateService, manualDownload };
