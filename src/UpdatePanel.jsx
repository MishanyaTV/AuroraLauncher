import React, { useEffect, useState } from "react";
import { RefreshCw, Download, ExternalLink } from "lucide-react";
export default function UpdatePanel() {
  const bridge = window.auroraUpdates;
  const [state, setState] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    bridge
      .state()
      .then((s) => {
        if (alive) setState(s);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    const off = bridge.subscribe((s) => {
      if (alive) setState(s);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  async function run(method, value) {
    setError("");
    setBusy(true);
    try {
      setState(await bridge[method](value));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const messages = {
    idle: "Проверяем стабильные версии в GitHub Releases.",
    checking: "Проверяем новую версию…",
    current: "Установлена актуальная версия.",
    available: `Доступна версия ${state?.availableVersion || ""}.`,
    downloading: `Скачиваем обновление: ${Math.round(state?.percent || 0)}%`,
    ready: `Версия ${state?.availableVersion || ""} готова к установке.`,
    installing: "Перезапускаем лаунчер для установки…",
    development: "Обновление доступно в собранном настольном приложении.",
    error: state?.error,
  };
  return (
    <section className="settings-card update-panel">
      <div className="settings-title">
        <div className="settings-icon">
          <RefreshCw size={22} />
        </div>
        <div>
          <h2>Обновления AuroraLauncher</h2>
          <p>
            {state?.version
              ? "Версия " + state.version
              : "Новые возможности без переустановки вручную"}
          </p>
        </div>
      </div>
      {!bridge ? (
        <p className="field-note">
          Проверка обновлений доступна в настольной версии.
        </p>
      ) : (
        <>
          <label className="sync-confirm">
            <input
              type="checkbox"
              checked={state?.automatic ?? true}
              disabled={busy || !state || state.status === "development"}
              onChange={(e) => run("preferences", e.target.checked)}
            />
            <span>
              {state?.native
                ? "Проверять и скачивать обновления автоматически"
                : "Проверять новые версии автоматически"}
            </span>
          </label>
          <p className="field-note">
            {state?.native
              ? "Проверяем при запуске и каждые 4 часа. После скачивания предложим перезапуск. Во время игры, работы сервера и загрузок установка заблокирована."
              : state?.portable
                ? "Portable хранит данные рядом с EXE в AuroraLauncherData. Новую версию скачай и замени EXE; папку данных сохрани."
                : state?.platform === "darwin"
                  ? "В этой macOS-сборке используется ad-hoc подпись: новая версия скачивается через релиз и устанавливается из DMG. Полная автоустановка требует подписи Apple Developer ID."
                  : "Для автоматической установки используй Linux AppImage. Для архива tar.gz новая версия скачивается через релиз."}
          </p>
          <p role="status">
            {messages[state?.status] || "Подключаем проверку обновлений…"}
          </p>
          {state?.status === "downloading" && (
            <progress
              className="update-progress"
              max="100"
              value={state.percent}
            />
          )}
          <div className="content-controls">
            <button
              className="button secondary"
              disabled={
                busy ||
                !state ||
                [
                  "development",
                  "checking",
                  "downloading",
                  "ready",
                  "installing",
                ].includes(state.status)
              }
              onClick={() => run("check")}
            >
              <RefreshCw size={15} />
              Проверить обновления
            </button>
            {state?.availableVersion &&
              ["available", "error"].includes(state.status) && (
                <button
                  className="button primary"
                  disabled={busy}
                  onClick={() => run("download")}
                >
                  {state.native ? (
                    <Download size={15} />
                  ) : (
                    <ExternalLink size={15} />
                  )}{" "}
                  {state.native ? "Скачать обновление" : "Скачать новую версию"}
                </button>
              )}
            {state?.status === "ready" && (
              <button
                className="button primary"
                disabled={busy}
                onClick={() => run("install")}
              >
                Перезапустить и обновить
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="loader-error">
          {error}
        </p>
      )}
    </section>
  );
}

export function UpdateBanner({ onOpen }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    const b = window.auroraUpdates;
    if (!b) return;
    let alive = true;
    b.state()
      .then((s) => {
        if (alive) setState(s);
      })
      .catch(() => {});
    const off = b.subscribe((s) => {
      if (alive) setState(s);
    });
    return () => {
      alive = false;
      off();
    };
  }, []);
  if (!state || !["available", "ready", "downloading"].includes(state.status))
    return null;
  return (
    <div className="info-box update-banner" role="status">
      <RefreshCw size={17} />
      <span>
        {state.status === "ready"
          ? `AuroraLauncher ${state.availableVersion} готов к установке`
          : state.status === "downloading"
            ? `Обновление лаунчера: ${Math.round(state.percent)}%`
            : `Доступен AuroraLauncher ${state.availableVersion}`}
      </span>
      <button className="text-button" onClick={onOpen}>
        Обновления →
      </button>
    </div>
  );
}
