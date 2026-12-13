import React, { useEffect, useState } from "react";
import {
  Download,
  Search,
  Package,
  RefreshCw,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
} from "lucide-react";
import api from "./api.js";
export default function ContentPanel({ instance, blocked, onRun }) {
  const base = "/instances/" + instance.id + "/content";
  const [type, setType] = useState("resourcepack"),
    [loader, setLoader] = useState("iris"),
    [query, setQuery] = useState(""),
    [offset, setOffset] = useState(0),
    [catalog, setCatalog] = useState({ hits: [], total: 0 }),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [selected, setSelected] = useState(null),
    [versions, setVersions] = useState([]),
    [version, setVersion] = useState(""),
    [versionLoading, setVersionLoading] = useState(false),
    [files, setFiles] = useState([]),
    [view, setView] = useState("catalog");
  const options = { type, loader };
  async function refresh() {
    setFiles(await api(base + "?" + new URLSearchParams({ type })));
  }
  useEffect(() => {
    const c = new AbortController();
    setFiles([]);
    api(
      base + "?" + new URLSearchParams({ type }),
      undefined,
      undefined,
      c.signal,
    )
      .then(setFiles)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => c.abort();
  }, [instance.id, type]);
  useEffect(() => {
    const c = new AbortController();
    setLoading(true);
    setError("");
    setCatalog({ hits: [], total: 0 });
    const timer = setTimeout(
      () =>
        api(
          base +
            "/catalog?" +
            new URLSearchParams({ ...options, q: query, offset }),
          undefined,
          undefined,
          c.signal,
        )
          .then(setCatalog)
          .catch((e) => {
            if (e.name !== "AbortError") setError(e.message);
          })
          .finally(() => {
            if (!c.signal.aborted) setLoading(false);
          }),
      250,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [instance.id, type, loader, query, offset]);
  useEffect(() => {
    setVersions([]);
    setVersion("");
    if (!selected) return;
    const c = new AbortController();
    setVersionLoading(true);
    setError("");
    api(
      base +
        "/versions?" +
        new URLSearchParams({ ...options, projectId: selected.id }),
      undefined,
      undefined,
      c.signal,
    )
      .then((v) => {
        setVersions(v);
        setVersion((v.find((x) => x.release) || v[0])?.id || "");
      })
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setVersionLoading(false);
      });
    return () => c.abort();
  }, [selected, instance.id, type, loader]);
  function reset() {
    setSelected(null);
    setOffset(0);
    setError("");
  }
  async function install() {
    const r = await onRun(
      "Скачиваем файлы из Modrinth…",
      () =>
        api(base + "/install", {
          ...options,
          projectId: selected.id,
          versionId: version,
        }),
      (r) =>
        r.alreadyInstalled
          ? "Эта версия уже скачана"
          : `Скачано файлов: ${r.installed.length}`,
    );
    if (r) {
      await refresh().catch((e) => setError(e.message));
      setSelected(null);
      setView("files");
    }
  }
  return (
    <div className="content-panel">
      <div className="sync-card">
        <div className="sync-card-heading">
          <div className="settings-icon">
            <Package size={23} />
          </div>
          <div>
            <span className="eyebrow">
              MODRINTH · MINECRAFT {instance.minecraft}
            </span>
            <h2>Новый облик твоего мира</h2>
          </div>
        </div>
        <p className="sync-description">
          Ресурспаки меняют текстуры и звуки, шейдеры — свет и атмосферу.
          Скачивай прямо в выбранную сборку.
        </p>
        <div className="content-controls">
          <div className="provider-tabs">
            {[
              ["resourcepack", "Ресурспаки"],
              ["shader", "Шейдеры"],
            ].map(([key, title]) => (
              <button
                key={key}
                disabled={blocked}
                className={type === key ? "selected" : ""}
                onClick={() => {
                  setType(key);
                  reset();
                }}
              >
                {title}
              </button>
            ))}
          </div>
          {type === "shader" && (
            <label>
              Обработчик шейдеров{" "}
              <select
                disabled={blocked}
                aria-label="Обработчик шейдеров"
                value={loader}
                onChange={(e) => {
                  setLoader(e.target.value);
                  reset();
                }}
              >
                <option value="iris">Iris</option>
                <option value="optifine">OptiFine / Oculus</option>
                <option value="canvas">Canvas</option>
              </select>
            </label>
          )}
        </div>
        <p className="field-note">
          {type === "shader"
            ? "Для работы шейдеров нужен соответствующий мод: установи Iris, Oculus или Canvas через «Добавить моды» либо подготовь OptiFine самостоятельно. После скачивания выбери шейдер в настройках игры."
            : "После скачивания включи ресурспак в настройках Minecraft → Наборы ресурсов. Подходит и для Vanilla."}{" "}
          Файлы проверяются по контрольным суммам. Существующие файлы не
          перезаписываются.
        </p>
      </div>
      <div className="content-controls">
        <div className="provider-tabs">
          <button
            className={view === "catalog" ? "selected" : ""}
            onClick={() => setView("catalog")}
          >
            Каталог
          </button>
          <button
            className={view === "files" ? "selected" : ""}
            onClick={() => {
              setView("files");
              setSelected(null);
            }}
          >
            Скачанные · {files.length}
          </button>
        </div>
        {view === "catalog" && (
          <label className="content-search">
            <Search size={16} />
            <input
              aria-label="Поиск контента Modrinth"
              placeholder={
                type === "shader" ? "Найти шейдер…" : "Найти ресурспак…"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                reset();
              }}
            />
          </label>
        )}
      </div>
      {error && (
        <div className="info-box" role="alert">
          {error}
        </div>
      )}
      {view === "files" ? (
        <section className="sync-card">
          <h3>{type === "shader" ? "shaderpacks" : "resourcepacks"}</h3>
          {files.length ? (
            files.map((f) => (
              <div className="content-file" key={f.filename}>
                <Check size={16} />
                <span>{f.filename}</span>
              </div>
            ))
          ) : (
            <p className="sync-description">
              Здесь пока нет ZIP-файлов. Выбери что-нибудь в каталоге.
            </p>
          )}
        </section>
      ) : (
        <>
          {selected && (
            <section className="sync-card content-selection">
              <button className="text-button" onClick={() => setSelected(null)}>
                <ArrowLeft size={14} />
                Закрыть выбор
              </button>
              <h3>{selected.name}</h3>
              <p className="sync-description">{selected.description}</p>
              <div className="content-controls">
                <select
                  aria-label="Версия контента"
                  value={version}
                  disabled={versionLoading || blocked}
                  onChange={(e) => setVersion(e.target.value)}
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                      {v.release ? "" : " · тестовая"}
                    </option>
                  ))}
                </select>
                <button
                  className="button primary"
                  disabled={blocked || versionLoading || !version}
                  onClick={install}
                >
                  <Download size={16} />
                  Скачать в сборку
                </button>
              </div>
              {versionLoading ? (
                <p>Получаем версии…</p>
              ) : (
                !versions.length && (
                  <p className="field-note">
                    Нет совместимой версии для выбранных параметров.
                  </p>
                )
              )}
            </section>
          )}
          {loading ? (
            <div className="sync-loading">
              <Loader2 className="spin" size={18} />
              Ищем в Modrinth…
            </div>
          ) : catalog.hits.length ? (
            <div className="mod-catalog-grid">
              {catalog.hits.map((p) => (
                <button
                  className={
                    "mod-catalog-card " +
                    (selected?.id === p.id ? "selected" : "")
                  }
                  key={p.id}
                  onClick={() => setSelected(p)}
                >
                  {p.icon ? <img src={p.icon} alt="" /> : <Package size={32} />}
                  <h3>{p.name}</h3>
                  <p>{p.description}</p>
                  <span className="mod-catalog-author">{p.author}</span>
                  <span className="mod-catalog-downloads">
                    <Download size={13} />
                    {Number(p.downloads).toLocaleString("ru-RU")}
                  </span>
                  <span className="mod-card-action">
                    Выбрать версию <ArrowRight size={14} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            !error && (
              <div className="sync-card">
                Ничего не найдено. Попробуй другое название или обработчик
                шейдеров.
              </div>
            )
          )}
          <div className="content-controls">
            <button
              className="button secondary"
              disabled={loading || offset === 0}
              onClick={() => {
                setOffset(Math.max(0, offset - 20));
                setSelected(null);
              }}
            >
              <ArrowLeft size={14} />
              Назад
            </button>
            <span>
              {catalog.total ? offset + 1 : 0}–
              {Math.min(offset + 20, catalog.total)} из {catalog.total}
            </span>
            <button
              className="button secondary"
              disabled={loading || offset + 20 >= catalog.total}
              onClick={() => {
                setOffset(offset + 20);
                setSelected(null);
              }}
            >
              Дальше
              <ArrowRight size={14} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
