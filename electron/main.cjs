const {
  app,
  BrowserWindow,
  shell,
  Menu,
  dialog,
  ipcMain,
} = require("electron");
const { findJava } = require("./runtime.cjs");
const path = require("node:path");
const { once } = require("node:events");
app.setName("AuroraLauncher");
if (process.platform === "win32" && process.env.PORTABLE_EXECUTABLE_DIR) {
  const portableData = path.join(
    process.env.PORTABLE_EXECUTABLE_DIR,
    "AuroraLauncherData",
  );
  require("node:fs").mkdirSync(portableData, { recursive: true });
  app.setPath("userData", portableData);
}
let backend,
  mainWindow,
  quitting = false;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
  app
    .whenReady()
    .then(async () => {
      process.env.AURORA_DATA_DIR = path.join(app.getPath("userData"), "data");
      process.env.PORT = "0";
      process.env.AURORA_JAVA_PATH = await findJava();
      const icon = path.join(__dirname, "../assets/icon.png");
      if (process.platform === "darwin") app.dock.setIcon(icon);
      app.setAboutPanelOptions({
        applicationName: "AuroraLauncher",
        applicationVersion: app.getVersion(),
        iconPath: icon,
        credits: "Твои миры. Твоя Aurora.",
      });
      Menu.setApplicationMenu(
        Menu.buildFromTemplate([
          {
            label: "AuroraLauncher",
            submenu: [
              { role: "about", label: "Об AuroraLauncher" },
              { type: "separator" },
              { role: "services", label: "Службы" },
              { type: "separator" },
              { role: "hide", label: "Скрыть AuroraLauncher" },
              { role: "hideOthers", label: "Скрыть остальные" },
              { role: "unhide", label: "Показать все" },
              { type: "separator" },
              { role: "quit", label: "Завершить AuroraLauncher" },
            ],
          },
          {
            label: "Правка",
            submenu: [
              { role: "undo" },
              { role: "redo" },
              { type: "separator" },
              { role: "cut" },
              { role: "copy" },
              { role: "paste" },
              { role: "selectAll" },
            ],
          },
          {
            label: "Вид",
            submenu: [
              { role: "resetZoom" },
              { role: "zoomIn" },
              { role: "zoomOut" },
              { type: "separator" },
              { role: "togglefullscreen" },
            ],
          },
          {
            label: "Окно",
            submenu: [
              { role: "minimize" },
              { role: "zoom" },
              { type: "separator" },
              { role: "front" },
            ],
          },
        ]),
      );
      backend = await import("../server/index.js");
      if (!backend.httpServer.listening)
        await once(backend.httpServer, "listening");
      const origin = `http://127.0.0.1:${backend.httpServer.address().port}`;
      mainWindow = new BrowserWindow({
        show: false,
        icon,
        width: 1440,
        height: 980,
        minWidth: 1050,
        minHeight: 720,
        title: "AuroraLauncher",
        titleBarStyle: "hidden",
        ...(process.platform === "darwin"
          ? { trafficLightPosition: { x: 16, y: 12 } }
          : {
              titleBarOverlay: {
                color: "#141713",
                symbolColor: "#dce6d8",
                height: 38,
              },
            }),
        backgroundColor: "#111310",
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, "preload.cjs"),
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      mainWindow.once("ready-to-show", () => mainWindow.show());
      mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https:\/\//.test(url)) shell.openExternal(url);
        return { action: "deny" };
      });
      mainWindow.webContents.on("will-navigate", (e, url) => {
        if (new URL(url).origin !== origin) e.preventDefault();
      });
      await require("./updates.cjs").setupUpdates({
        app,
        ipcMain,
        shell,
        window: mainWindow,
        origin,
        canInstall: () => !backend.isBusyForUpdate(),
        beforeInstall: async () => {
          await backend.shutdown();
          quitting = true;
        },
      });
      await mainWindow.loadURL(origin);
    })
    .catch((e) => {
      console.error(e);
      dialog.showErrorBox("Не удалось запустить AuroraLauncher", e.message);
      app.quit();
    });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (e) => {
    if (!quitting && backend) {
      e.preventDefault();
      quitting = true;
      backend.shutdown().finally(() => app.quit());
    }
  });
}
