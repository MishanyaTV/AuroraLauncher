import ContentPanel from "./ContentPanel.jsx";
import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Search,
  Puzzle,
  RefreshCw,
  Download,
  Upload,
  Undo2,
  Check,
  X,
  AlertCircle,
  Loader2,
  ShieldCheck,
  ChevronRight,
  Box,
  Clock,
  Info,
} from "lucide-react";
import api, { uploadMod } from "./api.js";
import { countMods } from "./format.js";
import ModrinthSyncPanel from "./ModrinthSyncPanel.jsx";
const compact = (n) =>
  Intl.NumberFormat("ru", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n || 0);
const fileSize = (n) =>
  n >= 1048576
    ? (n / 1048576).toFixed(1) + " МБ"
    : Math.ceil((n || 0) / 1024) + " КБ";
export default function ModsPage({ instance, onBack, onChanged, notify }) {
  const base = "/instances/" + instance.id + "/mods";
  const [tab, setTab] = useState("installed"),
    [mods, setMods] = useState([]),
    [loaded, setLoaded] = useState(false),
    [failure, setFailure] = useState(""),
    [pending, setPending] = useState(""),
    [canRestore, setCanRestore] = useState(false),
    [confirmRestore, setConfirmRestore] = useState(false),
    [checked, setChecked] = useState(null),
    [warnings, setWarnings] = useState([]),
    [query, setQuery] = useState(""),
    [source, setSource] = useState("modrinth"),
    [catalog, setCatalog] = useState([]),
    [catLoading, setCatLoading] = useState(false),
    [catError, setCatError] = useState(""),
    [offset, setOffset] = useState(0),
    [total, setTotal] = useState(0),
    [selected, setSelected] = useState(null),
    [versions, setVersions] = useState([]),
    [versionId, setVersionId] = useState(""),
    [versionLoading, setVersionLoading] = useState(false),
    [versionError, setVersionError] = useState(""),
    [loader, setLoader] = useState("Fabric"),
    [loaderVersions, setLoaderVersions] = useState([]),
    [loaderVersion, setLoaderVersion] = useState(""),
    [loaderError, setLoaderError] = useState("");
  const fileInput = useRef(null);
  const blocked =
    !!pending ||
    instance.running ||
    instance.launching ||
    instance.modifyingMods;
  const vanilla = instance.loader === "Vanilla";
  const rows = mods.map((mod) => ({
    ...mod,
    ...(checked?.mods.find(
      (m) => m.filename === mod.filename && m.sha512 === mod.sha512,
    ) || {}),
  }));
  const updates = rows.filter((m) => m.update);
  const visible = rows.filter(
    (m) =>
      (tab !== "updates" || m.update) &&
      [m.name, m.filename, ...(m.modIds || [])].some((s) =>
        s?.toLowerCase().includes(query.toLowerCase()),
      ),
  );
  async function load() {
    const data = await api(base);
    setMods(data.mods);
    setCanRestore(data.canRestore);
    setLoaded(true);
    return data;
  }
  useEffect(() => {
    load().catch((e) => {
      setFailure(e.message);
      setLoaded(true);
    });
  }, [instance.id]);
  useEffect(() => {
    if (!vanilla) return;
    let canceled = false;
    setLoaderVersions([]);
    setLoaderVersion("");
    setLoaderError("");
    api(base + "/loaders/" + loader)
      .then((list) => {
        if (canceled) return;
        setLoaderVersions(list);
        setLoaderVersion(
          (list.find((v) => v.stable) || list[0])?.version || "",
        );
        if (!list.length)
          setLoaderError("Для этой версии Minecraft загрузчик не найден.");
      })
      .catch((e) => {
        if (!canceled) setLoaderError(e.message);
      });
    return () => {
      canceled = true;
    };
  }, [loader, vanilla, instance.id]);
  useEffect(() => {
    if (tab !== "catalog" || vanilla) return;
    const controller = new AbortController();
    setCatLoading(true);
    setCatError("");
    const timer = setTimeout(
      () =>
        api(
          base +
            "/catalog?" +
            new URLSearchParams({ source, q: query, offset: String(offset) }),
          undefined,
          undefined,
          controller.signal,
        )
          .then((result) => {
            setCatalog(result.hits);
            setTotal(result.total);
          })
          .catch((e) => {
            if (e.name !== "AbortError") setCatError(e.message);
          })
          .finally(() => {
            if (!controller.signal.aborted) setCatLoading(false);
          }),
      300,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [tab, source, query, offset, instance.id, vanilla]);
  useEffect(() => {
    setOffset(0);
  }, [query, source]);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    setVersions([]);
    setVersionId("");
    setVersionError("");
    setVersionLoading(true);
    api(
      base +
        "/versions/" +
        selected.source +
        "/" +
        encodeURIComponent(selected.id),
      undefined,
      undefined,
      controller.signal,
    )
      .then((list) => {
        setVersions(list);
        setVersionId(
          (
            list.find((v) => v.recommended && v.release) ||
            list.find((v) => v.recommended) ||
            list.find((v) => v.release) ||
            list[0]
          )?.id || "",
        );
        if (!list.length)
          setVersionError("У проекта нет доступных JAR-версий.");
      })
      .catch((e) => {
        if (e.name !== "AbortError") setVersionError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setVersionLoading(false);
      });
    return () => controller.abort();
  }, [selected, instance.id]);
  async function change(label, action, message) {
    setFailure("");
    setPending(label);
    try {
      const result = await action();
      setChecked(null);
      setWarnings([]);
      setConfirmRestore(false);
      await load();
      await onChanged();
      if (message)
        notify(typeof message === "function" ? message(result) : message);
      return result;
    } catch (e) {
      setFailure(e.message);
      return null;
    } finally {
      setPending("");
    }
  }
  async function checkUpdates() {
    setFailure("");
    setPending("Проверяем совместимые стабильные версии…");
    try {
      const result = await api(base + "/check", {});
      setChecked(result);
      setWarnings(result.warnings || []);
      await load();
      await onChanged();
      notify(
        result.updates
          ? `Доступно обновлений: ${result.updates}`
          : "Проверка завершена. Доступных обновлений не найдено.",
      );
    } catch (e) {
      setFailure(e.message);
    } finally {
      setPending("");
    }
  }
  const chooseTab = (value) => {
    setTab(value);
    setQuery("");
    setSelected(null);
    setFailure("");
  };
  const updateFiles = (filenames) =>
    change(
      "Скачиваем обновления и проверяем зависимости…",
      () => api(base + "/update", { filenames }),
      "Моды обновлены. Предыдущие файлы сохранены в резервной копии.",
    );
  const installed = (project) =>
    mods.some(
      (m) =>
        m.source === project.source &&
        String(m.projectId) === String(project.id),
    );
  return (
    <>
      <button className="text-button mods-back" onClick={onBack}>
        <ArrowLeft size={15} />
        Мои сборки
      </button>
      <div className="page-heading with-action mods-heading">
        <div>
          <div className="eyebrow">ТВОЯ СБОРКА · ТВОИ ПРАВИЛА</div>
          <h1>
            {instance.name}
            <span className="heading-dot">.</span>
          </h1>
          <p>Моды, которые делают этот мир твоим.</p>
          <div className="mod-context">
            <span>
              <Box size={12} />
              Minecraft {instance.minecraft}
            </span>
            <span>
              {instance.loader} {instance.loaderVersion}
            </span>
            <span>
              <Puzzle size={12} />
              {countMods(mods.length)}
            </span>
          </div>
        </div>
        <div className="mods-heading-actions">
          <button
            className="button secondary"
            disabled={blocked || vanilla}
            onClick={() => fileInput.current?.click()}
          >
            <Upload size={15} />
            JAR-файл
          </button>
          <button
            className="button primary"
            disabled={blocked || vanilla}
            onClick={() => {
              chooseTab("catalog");
            }}
          >
            <Plus size={16} />
            Добавить моды
          </button>
          <input
            ref={fileInput}
            className="visually-hidden"
            type="file"
            accept=".jar"
            aria-label="Добавить локальный JAR-мод"
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file)
                await change(
                  "Проверяем и добавляем локальный мод…",
                  () => uploadMod(base + "/import", file),
                  "Мод добавлен в сборку.",
                );
            }}
          />
        </div>
      </div>
      {(instance.running || instance.launching) && (
        <div className="info-box mods-notice">
          <Info size={17} />
          <span>
            Просматривать моды можно сейчас. Для установки и обновления сначала
            закрой Minecraft.
          </span>
        </div>
      )}
      {failure && (
        <div className="error-banner" role="alert">
          <AlertCircle size={17} />
          <span>{failure}</span>
          <button aria-label="Скрыть ошибку" onClick={() => setFailure("")}>
            <X size={15} />
          </button>
        </div>
      )}
      {pending && (
        <div className="mods-progress" role="status">
          <Loader2 className="spin" size={17} />
          <div>
            <strong>{pending}</strong>
            <span>
              Дождись завершения. Изменения применятся после проверки всех
              файлов.
            </span>
          </div>
        </div>
      )}
      {vanilla && tab !== "content" && (
        <div className="mod-loader-setup">
          <div className="settings-icon">
            <Puzzle size={23} />
          </div>
          <div>
            <h2>Подготовим сборку к модам</h2>
            <p>
              Установи загрузчик для Minecraft {instance.minecraft}. Миры и
              настройки сохранятся.
            </p>
            <div className="loader-form">
              <select
                aria-label="Загрузчик для модов"
                value={loader}
                disabled={blocked}
                onChange={(e) => setLoader(e.target.value)}
              >
                {["Fabric", "Forge", "NeoForge", "Quilt"].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              <select
                aria-label="Версия загрузчика"
                value={loaderVersion}
                disabled={blocked || !loaderVersions.length}
                onChange={(e) => setLoaderVersion(e.target.value)}
              >
                {!loaderVersions.length ? (
                  <option>
                    {loaderError ? "Нет версий" : "Получаем версии…"}
                  </option>
                ) : (
                  loaderVersions.map((v) => (
                    <option value={v.version} key={v.version}>
                      {v.version}
                      {v.stable ? "" : " · тестовая"}
                    </option>
                  ))
                )}
              </select>
              <button
                className="button primary"
                disabled={blocked || !loaderVersion}
                onClick={() =>
                  change(
                    "Настраиваем загрузчик…",
                    () =>
                      api(base + "/loader", { loader, version: loaderVersion }),
                    "Загрузчик выбран. Его файлы установятся при запуске игры.",
                  )
                }
              >
                <Plus size={15} />
                Подключить {loader}
              </button>
            </div>
            {loaderError && <p className="loader-error">{loaderError}</p>}
          </div>
        </div>
      )}
      <div className="mods-nav-row">
        <div
          className="mods-tabs"
          role="tablist"
          aria-label="Управление модами"
        >
          {[
            ["installed", "Установленные", mods.length],
            ["catalog", "Добавить моды", null],
            ["updates", "Обновления", updates.length || null],
            ["sync", "Синхронизация", null],
            ["content", "Ресурспаки и шейдеры", null],
          ].map(([key, title, count]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => chooseTab(key)}
            >
              {title}
              {count !== null && <span>{count}</span>}
            </button>
          ))}
        </div>
        <button
          className="text-button"
          disabled={blocked || vanilla || !mods.length}
          onClick={checkUpdates}
        >
          <RefreshCw size={14} />
          Проверить обновления
        </button>
      </div>
      {tab === "content" ? (
        <ContentPanel instance={instance} blocked={blocked} onRun={change} />
      ) : tab === "sync" ? (
        <ModrinthSyncPanel
          instance={instance}
          mods={mods}
          blocked={blocked}
          onRun={change}
          onUpdates={() => {
            chooseTab("updates");
            checkUpdates();
          }}
        />
      ) : tab === "catalog" && !vanilla ? (
        <>
          <div className="catalog-toolbar mods-catalog-toolbar">
            <div className="provider-tabs">
              {["modrinth", "curseforge"].map((p) => (
                <button
                  key={p}
                  className={source === p ? "selected" : ""}
                  onClick={() => {
                    setSource(p);
                    setSelected(null);
                  }}
                >
                  <span className={"provider-dot " + p} />
                  {p === "modrinth" ? "Modrinth" : "CurseForge"}
                </button>
              ))}
            </div>
            <div className="search-box">
              <Search size={16} />
              <input
                aria-label="Поиск модов в каталоге"
                placeholder="Найти мод для этой сборки…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>
          <div className="mod-compatibility">
            <ShieldCheck size={14} />
            Каталог для Minecraft {instance.minecraft} · {instance.loader}
          </div>
          {selected && (
            <div className="mod-version-picker">
              <div className="mod-picker-header">
                {selected.icon ? (
                  <img src={selected.icon} alt="" />
                ) : (
                  <div className="mod-icon">
                    <Puzzle size={24} />
                  </div>
                )}
                <div>
                  <span className="eyebrow">ДОБАВЛЕНИЕ В СБОРКУ</span>
                  <h2>{selected.name}</h2>
                  <p>{selected.description}</p>
                </div>
                <button
                  className="icon-button"
                  aria-label="Закрыть выбор версии мода"
                  onClick={() => setSelected(null)}
                >
                  <X size={17} />
                </button>
              </div>
              <div className="mod-picker-actions">
                <label>
                  Версия мода
                  <select
                    aria-label="Версия устанавливаемого мода"
                    value={versionId}
                    onChange={(e) => setVersionId(e.target.value)}
                    disabled={blocked || versionLoading}
                  >
                    {versionLoading ? (
                      <option>Получаем версии…</option>
                    ) : (
                      versions.map((v) => (
                        <option value={v.id} key={v.id}>
                          {v.name}
                          {v.recommended ? " · для этой сборки" : ""}
                          {v.release ? "" : " · тестовая"}
                        </option>
                      ))
                    )}
                  </select>
                </label>
                <button
                  className="button primary"
                  disabled={blocked || !versionId || installed(selected)}
                  onClick={async () => {
                    await change(
                      "Скачиваем мод и обязательные зависимости…",
                      () =>
                        api(base + "/install", {
                          source: selected.source,
                          projectId: selected.id,
                          versionId,
                        }),
                      (r) =>
                        r.installed.length
                          ? `Добавлено модов: ${r.installed.length}`
                          : "Этот мод уже установлен.",
                    );
                  }}
                >
                  <Download size={16} />
                  {installed(selected)
                    ? "Уже установлен"
                    : "Установить в сборку"}
                </button>
              </div>
              {versionError && <p className="loader-error">{versionError}</p>}
              <p className="field-note">
                Недостающие обязательные зависимости скачаются автоматически.
                Версии и совместимость при установке не блокируют скачивание.
              </p>
            </div>
          )}
          {catLoading ? (
            <div className="mod-catalog-grid">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="skeleton mod-skeleton" />
              ))}
            </div>
          ) : catError ? (
            <div className="mods-empty">
              <AlertCircle size={28} />
              <h3>Не удалось открыть каталог</h3>
              <p>{catError}</p>
            </div>
          ) : catalog.length ? (
            <>
              <div className="mod-catalog-grid">
                {catalog.map((project) => (
                  <button
                    className={
                      "mod-catalog-card " +
                      (selected?.id === project.id &&
                      selected?.source === project.source
                        ? "selected"
                        : "")
                    }
                    key={project.id}
                    onClick={() => setSelected(project)}
                  >
                    {project.icon ? (
                      <img src={project.icon} alt="" loading="lazy" />
                    ) : (
                      <div className="mod-icon">
                        <Puzzle size={24} />
                      </div>
                    )}
                    <div>
                      <h3>{project.name}</h3>
                      <span className="mod-catalog-author">
                        от {project.author}
                      </span>
                      <p>{project.description}</p>
                      <span className="mod-catalog-downloads">
                        <Download size={11} />
                        {compact(project.downloads)} загрузок
                      </span>
                    </div>
                    <span
                      className={
                        "mod-card-action " +
                        (installed(project) ? "installed" : "")
                      }
                    >
                      {installed(project) ? (
                        <Check size={17} />
                      ) : (
                        <Plus size={18} />
                      )}
                    </span>
                  </button>
                ))}
              </div>
              <div className="pagination">
                <button
                  className="button secondary"
                  disabled={!offset}
                  onClick={() => setOffset(Math.max(0, offset - 20))}
                >
                  Назад
                </button>
                <span>
                  {Math.floor(offset / 20) + 1} /{" "}
                  {Math.max(1, Math.ceil(total / 20))}
                </span>
                <button
                  className="button secondary"
                  disabled={offset + 20 >= total}
                  onClick={() => setOffset(offset + 20)}
                >
                  Дальше
                  <ArrowRight size={14} />
                </button>
              </div>
            </>
          ) : (
            <div className="mods-empty">
              <Search size={28} />
              <h3>Подходящих модов не нашлось</h3>
              <p>
                Попробуй другое название. Поиск ограничен версией Minecraft и
                загрузчиком этой сборки.
              </p>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mods-list-toolbar">
            <div className="search-box">
              <Search size={16} />
              <input
                aria-label="Поиск установленных модов"
                placeholder="Название, ID или имя файла…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="mods-list-actions">
              {tab === "updates" && updates.length > 0 && (
                <button
                  className="button primary"
                  disabled={blocked}
                  onClick={() => updateFiles(updates.map((m) => m.filename))}
                >
                  <Download size={15} />
                  Обновить все · {updates.length}
                </button>
              )}
              <button
                className="icon-button"
                title="Обновить список модов"
                disabled={blocked}
                onClick={() => load().catch((e) => setFailure(e.message))}
              >
                <RefreshCw size={16} />
              </button>
            </div>
          </div>
          {warnings.map((warning, n) => (
            <div className="info-box mods-notice" key={n}>
              <AlertCircle size={16} />
              <span>{warning}</span>
            </div>
          ))}
          {tab === "updates" && checked && (
            <div className="mod-check-summary">
              <ShieldCheck size={18} />
              <span>
                {updates.length
                  ? `Найдены стабильные обновления: ${updates.length}`
                  : "Доступных стабильных обновлений не найдено."}
              </span>
              <small>
                {rows.filter(
                  (m) =>
                    m.updateStatus === "error" ||
                    m.updateStatus === "unrecognized",
                ).length > 0
                  ? "Для некоторых файлов проверка недоступна — подробности во вкладке установленных модов."
                  : "Minecraft и загрузчик остаются прежними."}
              </small>
            </div>
          )}
          {!loaded ? (
            <div className="mods-empty">
              <Loader2 size={26} className="spin" />
              <p>Читаем файлы сборки…</p>
            </div>
          ) : visible.length ? (
            <div className="mod-list">
              <div className="mod-table-heading">
                <span>Мод</span>
                <span>Версия</span>
                <span>Обновление</span>
              </div>
              {visible.map((mod) => (
                <article className="mod-row" key={mod.filename}>
                  {mod.icon ? (
                    <img src={mod.icon} alt="" loading="lazy" />
                  ) : (
                    <div className="mod-icon">
                      <Puzzle size={21} />
                    </div>
                  )}
                  <div className="mod-row-info">
                    <h3>{mod.name}</h3>
                    <p title={mod.filename}>{mod.filename}</p>
                    <div>
                      <span className={"mod-source " + mod.source}>
                        {mod.source === "modrinth"
                          ? "Modrinth"
                          : mod.source === "curseforge"
                            ? "CurseForge"
                            : "Локальный JAR"}
                      </span>
                      <span>{fileSize(mod.size)}</span>
                      {mod.author && (
                        <span className="mod-author">{mod.author}</span>
                      )}
                    </div>
                    {(mod.error || mod.updateError) && (
                      <p className="mod-row-error">
                        {mod.error || mod.updateError}
                      </p>
                    )}
                    {mod.updateStatus === "unrecognized" && !mod.error && (
                      <p className="mod-row-note">
                        Файл не распознан в каталогах. Автоматическое обновление
                        недоступно.
                      </p>
                    )}
                  </div>
                  <div className="mod-row-version">
                    <span>{mod.version || "Не указана"}</span>
                    {mod.update && (
                      <small>
                        <ArrowRight size={11} />
                        {mod.update.name}
                      </small>
                    )}
                  </div>
                  <div className="mod-row-update">
                    {mod.update ? (
                      <button
                        className="button secondary"
                        disabled={blocked}
                        onClick={() => updateFiles([mod.filename])}
                      >
                        <Download size={13} />
                        Обновить
                      </button>
                    ) : mod.updateStatus === "current" ? (
                      <span className="mod-up-to-date">
                        <Check size={13} />
                        Актуален
                      </span>
                    ) : (
                      <span className="mod-check-pending">
                        {mod.updateStatus === "error"
                          ? "Не проверен"
                          : mod.updateStatus === "unrecognized"
                            ? "Локальный файл"
                            : "Не проверен"}
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="mods-empty">
              <Puzzle size={32} />
              <h3>
                {query
                  ? "Ничего не нашлось"
                  : tab === "updates"
                    ? checked
                      ? "Доступных обновлений нет"
                      : "Все обновления — здесь"
                    : "Пока без модов"}
              </h3>
              <p>
                {query
                  ? "Измени поисковый запрос."
                  : tab === "updates"
                    ? checked
                      ? "Проверка завершена. Повторить ее можно в любой момент."
                      : "Нажми «Проверить обновления», чтобы найти стабильные версии под эту сборку."
                    : vanilla
                      ? "Подключи загрузчик выше, а затем выбери моды из каталога."
                      : "Добавь мод из каталога или выбери свой JAR-файл."}
              </p>
              {!vanilla && tab === "installed" && (
                <button
                  className="button primary"
                  onClick={() => chooseTab("catalog")}
                >
                  <Plus size={16} />
                  Найти моды
                </button>
              )}
              {tab === "updates" && (
                <button
                  className="button secondary"
                  disabled={blocked || !mods.length}
                  onClick={checkUpdates}
                >
                  <RefreshCw size={15} />
                  Проверить обновления
                </button>
              )}
            </div>
          )}
        </>
      )}
      {canRestore && (
        <div className="mod-backup-bar">
          <div>
            <Undo2 size={17} />
            <span>
              Предыдущие файлы сохранены
              <small>Можно отменить последнее изменение состава модов.</small>
            </span>
          </div>
          <button
            className="text-button"
            disabled={blocked}
            onClick={() => setConfirmRestore(!confirmRestore)}
          >
            Откатить изменение
          </button>
        </div>
      )}
      {confirmRestore && (
        <div className="mod-restore-confirm">
          <p>
            Вернуть набор модов до последнего изменения? Сохранения мира и
            настройки не затрагиваются.
          </p>
          <button
            className="button secondary"
            onClick={() => setConfirmRestore(false)}
          >
            Отмена
          </button>
          <button
            className="button primary"
            disabled={blocked}
            onClick={() =>
              change(
                "Восстанавливаем предыдущие файлы…",
                () => api(base + "/restore", {}),
                "Предыдущий набор модов восстановлен.",
              )
            }
          >
            <Undo2 size={15} />
            Восстановить
          </button>
        </div>
      )}
      <footer className="mods-footer">
        <ShieldCheck size={13} />
        Новые файлы проверяются по контрольным суммам. Изменения применяются
        отдельно для этой сборки.
      </footer>
    </>
  );
}
