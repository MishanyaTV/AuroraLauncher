const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "auroraUpdates",
  Object.freeze({
    state: () => ipcRenderer.invoke("aurora-updates:state"),
    check: () => ipcRenderer.invoke("aurora-updates:check"),
    download: () => ipcRenderer.invoke("aurora-updates:download"),
    install: () => ipcRenderer.invoke("aurora-updates:install"),
    preferences: (value) =>
      ipcRenderer.invoke("aurora-updates:preferences", value),
    subscribe: (callback) => {
      const listener = (_event, state) => callback(state);
      ipcRenderer.on("aurora-updates:status", listener);
      return () =>
        ipcRenderer.removeListener("aurora-updates:status", listener);
    },
  }),
);

contextBridge.exposeInMainWorld(
  "auroraDesktop",
  Object.freeze({ platform: process.platform }),
);
