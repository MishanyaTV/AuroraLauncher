import React, { useEffect, useState } from "react";
import AccountPanel from "./AccountPanel.jsx";
import ModsPage from "./ModsPage.jsx";
import api from "./api.js";
import { countMods } from "./format.js";
import { createRoot } from "react-dom/client";
import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
} from "motion/react";
import "@fontsource-variable/manrope";
import {
  Library,
  Compass,
  Server,
  Download,
  Settings,
  Plus,
  Search,
  ArrowUpRight,
  ArrowRight,
  Play,
  MoreHorizontal,
  X,
  Check,
  ChevronDown,
  ChevronRight,
  Box,
  Globe2,
  FolderOpen,
  Cpu,
  HardDrive,
  Terminal,
  Square,
  Copy,
  Trash2,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogIn,
  ExternalLink,
  SlidersHorizontal,
  Sparkles,
  Leaf,
  Command,
  Monitor,
  ShieldCheck,
  Send,
  Mountain,
  Clock,
  Info,
} from "lucide-react";
import "./styles.css";
const format = (n) =>
  Intl.NumberFormat("ru", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n || 0);
const navs = [
  ["library", "Мои сборки", Library],
  ["catalog", "Открыть новое", Compass],
  ["servers", "Мои серверы", Server],
  ["downloads", "Загрузки", Download],
];
function Aurora({ small = false }) {
  return (
    <svg
      className={small ? "aurora small" : "aurora"}
      viewBox="0 0 42 42"
      fill="none"
    >
      <path
        d="M7 30 18 9c1-2 4-2 5 0l12 24H24l-4-9-3 6H7Z"
        fill="currentColor"
      />
      <path d="m23 10 5 10 4-6-4-8z" fill="currentColor" opacity=".4" />
    </svg>
  );
}
function Landscape() {
  return (
    <svg
      viewBox="0 0 1100 420"
      preserveAspectRatio="xMidYMid slice"
      className="landscape"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#172f2d" />
          <stop offset="1" stopColor="#668c74" />
        </linearGradient>
        <linearGradient id="fog" x2="0" y2="1">
          <stop stopColor="#699e81" stopOpacity="0" />
          <stop offset="1" stopColor="#9db38c" stopOpacity=".3" />
        </linearGradient>
        <linearGradient id="overlay">
          <stop stopColor="#14231c" stopOpacity=".98" />
          <stop offset=".48" stopColor="#14231c" stopOpacity=".72" />
          <stop offset="1" stopColor="#14231c" stopOpacity="0" />
        </linearGradient>
        <pattern
          id="grain"
          width="19"
          height="19"
          patternUnits="userSpaceOnUse"
        >
          <rect width="19" height="19" fill="transparent" />
          <rect width="5" height="5" fill="#d5efbc" opacity=".025" />
        </pattern>
      </defs>
      <rect width="1100" height="420" fill="url(#sky)" />
      <circle cx="817" cy="92" r="34" fill="#e6e5bb" opacity=".7" />
      <path
        d="M310 245h70v-40h40v-32h35v-45h50v-38h48v37h42v40h27v50h67v-22h40v-70h28v-25h42v-42h54v32h29v48h40v27h54v51h89v160H310Z"
        fill="#4d7064"
      />
      <path
        d="M585 132h22v-33h33V65h30v-25h37v35h25v47h30v40h24v123H585Z"
        fill="#476a60"
      />
      <path
        d="M640 65h30V40h37v35h25v47h-21V96h-31v-9h-40z"
        fill="#a9b5a0"
        opacity=".7"
      />
      <path
        d="M760 266v-34h35v-46h43v-28h29v-32h47v28h32v61h46v25h61v43h47v137H700Z"
        fill="#284f42"
      />
      <path
        d="M900 150h17v64h-17zm-65 59h14v57h-14zm114 13h18v64h-18"
        fill="#253d2e"
      />
      <path
        d="M878 160h58v-22h-14v-26h-28v26h-16zm-58 63h44v-18h-10v-24h-22v24h-12zm113 13h51v-22h-12v-27h-25v27h-14z"
        fill="#426747"
      />
      <path
        d="M410 362h87v-22h61v-27h45v-30h55v-17h92v25h43v28h68v26h72v19h167v56H410Z"
        fill="#4a7150"
      />
      <path
        d="M504 366h74v-31h60v-31h84v-15h36v28h46v29h64v22h100v52H510Z"
        fill="#354d37"
      />
      <path
        d="M722 305h35v22h49v22h62v19h-96v-23h-44v-19h-52z"
        fill="#7f9470"
      />
      <path
        d="M722 305h35v14h-35zm-46 21h52v10h-52zm96 23h96v12h-96z"
        fill="#a8b48d"
      />
      <path
        d="M0 335h91v-32h54v-35h63v18h62v-21h52v35h61v39h77v81H0Z"
        fill="#24422f"
      />
      <path d="M934 365h166v55H856v-27h78z" fill="#1f3829" />
      <g fill="#173a2b">
        <path d="M1008 305h19v-93h-19z" />
        <path d="M966 242h102v-30h-17v-34h-24v-34h-21v33h-22v34h-18z" />
        <path d="M523 315h12v-70h-12z" />
        <path d="M499 275h61v-23h-12v-24h-12v-20h-13v21h-13v23h-11z" />
      </g>
      <g fill="#669365" opacity=".7">
        <rect x="590" y="302" width="10" height="6" />
        <rect x="615" y="287" width="11" height="6" />
        <rect x="810" y="327" width="9" height="5" />
        <rect x="850" y="335" width="8" height="5" />
      </g>
      <rect width="1100" height="420" fill="url(#fog)" />
      <rect width="1100" height="420" fill="url(#overlay)" />
      <rect width="1100" height="420" fill="url(#grain)" />
    </svg>
  );
}
const PackCard = ({ p, onInstall }) => (
  <button className="pack-card" onClick={() => onInstall(p)}>
    <div
      className="pack-art"
      style={
        p.image
          ? {
              backgroundImage: `linear-gradient(0deg, #121a13aa, transparent),url("${p.image}")`,
            }
          : undefined
      }
    >
      {!p.image && <Landscape />}
      <span className="source-label">
        {p.source === "modrinth" ? "● Modrinth" : "♨ CurseForge"}
      </span>
      <span className="card-arrow">
        <ArrowUpRight size={18} />
      </span>
      {p.icon && (
        <img className="pack-icon" src={p.icon} alt="" loading="lazy" />
      )}
    </div>
    <div className="pack-info">
      <h3>{p.name}</h3>
      <span className="byline">от {p.author}</span>
      <p>{p.description}</p>
      <div className="pack-footer">
        <span>
          <Download size={12} />
          {format(p.downloads)}
        </span>
        <span>
          {p.categories?.find((c) =>
            ["fabric", "forge", "neoforge", "quilt"].includes(c.toLowerCase()),
          ) || "Модпак"}
        </span>
      </div>
    </div>
  </button>
);
const Empty = ({ icon: Icon = Box, title, children }) => (
  <div className="empty">
    <div className="empty-icon">
      <Icon size={28} />
    </div>
    <h3>{title}</h3>
    {children}
  </div>
);

function App() {
  const reduceMotion = useReducedMotion();
  const [page, setPage] = useState("library"),
    [modsInstanceId, setModsInstanceId] = useState(null),
    [data, setData] = useState({
      instances: [],
      servers: [],
      jobs: [],
      settings: { globalServers: [] },
    }),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [modal, setModal] = useState(null),
    [query, setQuery] = useState(""),
    [libraryQuery, setLibraryQuery] = useState(""),
    [source, setSource] = useState("modrinth"),
    [catalog, setCatalog] = useState([]),
    [catLoading, setCatLoading] = useState(true),
    [catError, setCatError] = useState(""),
    [filter, setFilter] = useState(""),
    [game, setGame] = useState(""),
    [sort, setSort] = useState("downloads"),
    [offset, setOffset] = useState(0),
    [total, setTotal] = useState(0),
    [activeServer, setActiveServer] = useState(null),
    [logId, setLogId] = useState(null),
    [logs, setLogs] = useState([]),
    [command, setCommand] = useState(""),
    [busy, setBusy] = useState(false),
    [versions, setVersions] = useState([]),
    [selectedVersion, setSelectedVersion] = useState(""),
    [installName, setInstallName] = useState(""),
    [versionError, setVersionError] = useState(""),
    [versionLoading, setVersionLoading] = useState(false);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement;
    document.body.style.overflow = "hidden";
    const dialog = document.querySelector(".modal");
    dialog?.querySelector("button,input,select")?.focus();
    const handle = (e) => {
      if (e.key === "Escape") setModal(null);
      if (e.key === "Tab" && dialog) {
        const items = [
          ...dialog.querySelectorAll(
            "button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]",
          ),
        ];
        const first = items[0],
          last = items.at(-1);
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", handle);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", handle);
      previous?.focus();
    };
  }, [modal]);
  const notify = (m) => {
    setToast(m);
    setTimeout(() => setToast(""), 4500);
  };
  const refresh = async () => {
    try {
      setData(await api("/state"));
      setError("");
    } catch (e) {
      setError(
        "Связь с приложением прервалась. Закройте и снова откройте AuroraLauncher.",
      );
    }
  };
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 2000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    let canceled = false;
    setCatLoading(true);
    setCatError("");
    const timer = setTimeout(async () => {
      try {
        const d = await api(
          "/catalog?" +
            new URLSearchParams({
              q: query,
              source,
              loader: filter,
              game,
              sort,
              offset: String(offset),
            }),
        );
        if (!canceled) {
          setCatalog(d.hits);
          setTotal(d.total);
        }
      } catch (e) {
        if (!canceled) {
          setCatError(e.message);
          setCatalog([]);
        }
      } finally {
        if (!canceled) setCatLoading(false);
      }
    }, 350);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [
    query,
    source,
    filter,
    game,
    sort,
    offset,
    data.settings.hasCurseforgeKey,
  ]);
  useEffect(() => {
    setOffset(0);
  }, [query, source, filter, game, sort]);
  const server =
    data.servers.find((s) => s.id === activeServer) || data.servers[0];
  const currentLog = logId || (page === "servers" ? server?.id : null);
  useEffect(() => {
    if (!currentLog) return;
    let canceled = false;
    const load = () =>
      api("/logs/" + currentLog).then((x) => {
        if (!canceled) setLogs(x);
      });
    setLogs([]);
    load();
    const id = setInterval(load, 1500);
    return () => {
      canceled = true;
      clearInterval(id);
    };
  }, [currentLog]);
  const act = async (fn, msg) => {
    setBusy(true);
    try {
      const result = await fn();
      if (msg) notify(typeof msg === "function" ? msg(result) : msg);
      await refresh();
      return result;
    } catch (e) {
      notify(e.message);
    } finally {
      setBusy(false);
    }
  };
  const openFolder = async (type, id) => {
    try {
      const result = await api("/folder", { type, id });
      if (result.path) {
        await navigator.clipboard.writeText(result.path);
        notify("Путь к папке скопирован");
      }
    } catch (e) {
      notify(e.message);
    }
  };
  const openInstall = async (project) => {
    setModal({ type: "install", project });
    setVersions([]);
    setSelectedVersion("");
    setInstallName(project.name);
    setVersionError("");
    setVersionLoading(true);
    try {
      const v = await api(`/versions/${project.source}/${project.id}`);
      setVersions(v);
      setSelectedVersion(v[0]?.id || "");
      if (!v.length) setVersionError("Нет доступных файлов модпака");
    } catch (e) {
      setVersionError(e.message);
    } finally {
      setVersionLoading(false);
    }
  };
  const changePage = (p) => {
    setPage(p);
    setQuery("");
    setLogId(null);
    if (p === "library") {
      setSource("modrinth");
      setFilter("");
      setGame("");
      setSort("downloads");
      setOffset(0);
    }
  };
  const openMods = (instance) => {
    setModsInstanceId(instance.id);
    setModal(null);
    changePage("mods");
  };
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [page]);
  const activeJobs = data.jobs.filter((j) => j.status === "downloading").length;
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button
          aria-label="Aurora — библиотека"
          className="brand"
          onClick={() => changePage("library")}
        >
          <Aurora />
          <div>
            AURORA<span>MINECRAFT LAUNCHER</span>
          </div>
        </button>
        <div className="workspace-label">ТВОЕ ПРОСТРАНСТВО</div>
        <nav>
          {navs.map(([id, label, Icon]) => (
            <button
              aria-label={label}
              key={id}
              className={
                page === id || (id === "library" && page === "mods")
                  ? "nav-item active"
                  : "nav-item"
              }
              onClick={() => changePage(id)}
            >
              <Icon size={19} />
              <span>{label}</span>
              {id === "library" && <small>{data.instances.length}</small>}
              {id === "servers" && data.servers.length > 0 && (
                <small>{data.servers.length}</small>
              )}
              {id === "downloads" && activeJobs > 0 && (
                <small className="live">{activeJobs}</small>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <div className="note-illustration">
            <Mountain size={30} />
            <Sparkles size={14} />
          </div>
          <p>
            Больше миров.
            <br />
            Больше возможностей.
          </p>
          <span>
            Твое следующее приключение
            <br />
            начинается здесь.
          </span>
          <button onClick={() => changePage("catalog")}>
            Исследовать <ArrowUpRight size={14} />
          </button>
        </div>
        <div className="sidebar-bottom">
          <button
            aria-label="Настройки"
            className={page === "settings" ? "nav-item active" : "nav-item"}
            onClick={() => changePage("settings")}
          >
            <Settings size={19} />
            <span>Настройки</span>
          </button>
          <button
            aria-label="Игровой профиль"
            className="account"
            onClick={() => setModal({ type: "account" })}
          >
            <div className="avatar">
              {data.account?.name?.slice(0, 1) || "A"}
            </div>
            <div>
              <strong>
                {data.account?.name || data.settings.username || "AuroraPlayer"}
              </strong>
              <span>
                <i />{" "}
                {data.account ? "Microsoft · подключен" : "Локальный профиль"}
              </span>
            </div>
            <ChevronDown size={14} />
          </button>
          <div className="app-version">
            <span>
              Aurora <b>0.1.4</b>
            </span>
            <span>JAVA EDITION</span>
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Личное пространство</span>
            <ChevronRight size={13} />
            <strong>
              {
                {
                  library: "Библиотека",
                  catalog: "Каталог",
                  servers: "Серверы",
                  downloads: "Загрузки",
                  settings: "Настройки",
                  mods: "Моды сборки",
                }[page]
              }
            </strong>
          </div>
          <div className="top-actions">
            <span className="connection">
              <i className={error ? "offline" : ""} />
              {error ? "Нет связи" : "Система готова"}
            </span>
            <button
              className="icon-button"
              title="Загрузки"
              onClick={() => changePage("downloads")}
            >
              <Download size={18} />
              {activeJobs > 0 && <i className="notification-dot" />}
            </button>
            <div className="header-avatar">A</div>
          </div>
        </header>
        <AnimatePresence mode="wait" initial={false}>
          <motion.main
            key={page}
            initial={{ opacity: 0, y: reduceMotion ? 0 : 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : -5 }}
            transition={{
              duration: reduceMotion ? 0 : 0.18,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            {error && (
              <div className="error-banner">
                <AlertCircle size={16} />
                {error}
                <button onClick={refresh}>Повторить</button>
              </div>
            )}
            {page === "library" && (
              <>
                <div className="page-heading">
                  <div className="eyebrow">ДОБРО ПОЖАЛОВАТЬ ДОМОЙ</div>
                  <h1>
                    Мои сборки<span className="heading-dot">.</span>
                  </h1>
                  <p>У каждого мира — своя история. Продолжим твою?</p>
                </div>
                <section className="hero">
                  <Landscape />
                  <div className="hero-copy">
                    <span className="hero-tag">
                      <span /> МИР БЕЗ ГРАНИЦ
                    </span>
                    <h2>
                      Большие приключения.
                      <br />
                      <em>Твоя собственная Aurora.</em>
                    </h2>
                    <p>
                      Собирай, исследуй, играй с друзьями.
                      <br />
                      Все твои миры — в одном месте.
                    </p>
                    <button
                      className="button primary"
                      onClick={() => changePage("catalog")}
                    >
                      Открыть новые миры <ArrowUpRight size={17} />
                    </button>
                  </div>
                  <div className="hero-caption">
                    <span className="pixel-star">✦</span>
                    <div>
                      СОЗДАНО ДЛЯ ТВОИХ ИДЕЙ
                      <small>Minecraft Java Edition</small>
                    </div>
                  </div>
                  <span className="hero-count">
                    01 <span>/</span> AURORA
                  </span>
                </section>
                <section className="library-section">
                  <div className="section-heading">
                    <div>
                      <h2>
                        Твоя библиотека{" "}
                        <span className="count">{data.instances.length}</span>
                      </h2>
                      <span className="section-sub">
                        Отдельный мир для каждой идеи
                      </span>
                    </div>
                    <div className="section-actions">
                      {data.instances.length > 0 && (
                        <div className="search-box library-search">
                          <Search size={14} />
                          <input
                            aria-label="Поиск по библиотеке"
                            placeholder="Найти сборку…"
                            value={libraryQuery}
                            onChange={(e) => setLibraryQuery(e.target.value)}
                          />
                        </div>
                      )}
                      <button
                        className="button subtle"
                        onClick={() => setModal({ type: "create" })}
                      >
                        <Plus size={16} /> Создать сборку
                      </button>
                    </div>
                  </div>
                  {data.instances.length === 0 ? (
                    <div className="library-empty">
                      <div className="empty-block-icon">
                        <Box size={28} />
                        <span>+</span>
                      </div>
                      <div>
                        <h3>Здесь поселятся твои миры</h3>
                        <p>Установи готовый модпак или создай сборку с нуля.</p>
                      </div>
                      <button
                        className="button secondary"
                        onClick={() => changePage("catalog")}
                      >
                        Выбрать модпак <ArrowRight size={16} />
                      </button>
                    </div>
                  ) : (
                    <div className="instances-grid">
                      {data.instances
                        .filter((i) =>
                          i.name
                            .toLowerCase()
                            .includes(libraryQuery.toLowerCase()),
                        )
                        .map((i) => (
                          <article className="instance-card" key={i.id}>
                            <div className="instance-art">
                              {i.image ? (
                                <img src={i.image} alt="" />
                              ) : (
                                <Landscape />
                              )}
                              <div className="instance-loader">{i.loader}</div>
                              <button
                                className="icon-button more"
                                title="Параметры сборки"
                                onClick={() =>
                                  setModal({ type: "instance", instance: i })
                                }
                              >
                                <MoreHorizontal size={20} />
                              </button>
                              {i.icon ? (
                                <img
                                  className="instance-icon"
                                  src={i.icon}
                                  alt=""
                                />
                              ) : (
                                <div className="instance-icon fallback">
                                  <Box size={30} />
                                </div>
                              )}
                            </div>
                            <div className="instance-content">
                              <h3>{i.name}</h3>
                              <div className="instance-meta">
                                <span>Minecraft {i.minecraft}</span>
                                <span>·</span>
                                <span>{countMods(i.modCount)}</span>
                              </div>
                              <div className="instance-bottom">
                                <span>
                                  <Clock size={12} />
                                  {i.playTime
                                    ? `${i.playTime} мин`
                                    : "Еще не играли"}
                                </span>
                                <button
                                  className="button secondary mod-shortcut"
                                  onClick={() => openMods(i)}
                                >
                                  <Box size={13} />
                                  Моды
                                </button>
                                <button
                                  className="button play-button"
                                  disabled={
                                    i.running || i.launching || i.modifyingMods
                                  }
                                  onClick={() =>
                                    act(
                                      () =>
                                        api(`/instances/${i.id}/launch`, {}),
                                      "Запуск начат. Подготовка файлов может занять несколько минут.",
                                    )
                                  }
                                >
                                  <Play size={14} fill="currentColor" />
                                  {i.running
                                    ? "В игре"
                                    : i.launching
                                      ? "Запуск…"
                                      : "Играть"}
                                </button>
                              </div>
                            </div>
                          </article>
                        ))}
                      <button
                        className="add-instance"
                        onClick={() => setModal({ type: "create" })}
                      >
                        <span>
                          <Plus size={24} />
                        </span>
                        <strong>Новый мир</strong>
                        <small>Создать свою сборку</small>
                      </button>
                    </div>
                  )}
                </section>
                <section className="recommendations">
                  <div className="section-heading">
                    <div>
                      <div className="heading-with-icon">
                        <Compass size={18} />
                        <h2>Стоит попробовать</h2>
                      </div>
                      <span className="section-sub">
                        Популярные модпаки от сообщества Modrinth
                      </span>
                    </div>
                    <button
                      className="text-button"
                      onClick={() => changePage("catalog")}
                    >
                      Весь каталог <ArrowRight size={15} />
                    </button>
                  </div>
                  {catLoading ? (
                    <div className="cards-grid">
                      {[1, 2, 3].map((n) => (
                        <div className="skeleton" key={n} />
                      ))}
                    </div>
                  ) : catError ? (
                    <div className="inline-error">
                      <AlertCircle size={18} />
                      <span>{catError}</span>
                      <button onClick={() => changePage("catalog")}>
                        Открыть каталог
                      </button>
                    </div>
                  ) : (
                    <div className="cards-grid">
                      {catalog.slice(0, 3).map((p) => (
                        <PackCard p={p} onInstall={openInstall} key={p.id} />
                      ))}
                    </div>
                  )}
                </section>
                <footer className="page-footer">
                  <span>
                    <Leaf size={13} /> Меньше настроек. Больше Minecraft.
                  </span>
                  <span>Сделано для любопытных.</span>
                </footer>
              </>
            )}
            {page === "catalog" && (
              <>
                <div className="page-heading">
                  <div className="eyebrow">СЛЕДУЙ ЗА ЛЮБОПЫТСТВОМ</div>
                  <h1>
                    Открыть новое<span className="heading-dot">.</span>
                  </h1>
                  <p>Тысячи миров. Бесконечно много способов играть.</p>
                </div>
                <div className="catalog-toolbar">
                  <div className="provider-tabs">
                    {["modrinth", "curseforge"].map((s) => (
                      <button
                        className={source === s ? "selected" : ""}
                        key={s}
                        onClick={() => setSource(s)}
                      >
                        <span className={"provider-dot " + s} />
                        {s === "modrinth" ? "Modrinth" : "CurseForge"}
                      </button>
                    ))}
                  </div>
                  <div className="search-box">
                    <Search size={17} />
                    <input
                      aria-label="Поиск модпаков"
                      placeholder="Найти свое приключение…"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    {query && (
                      <button onClick={() => setQuery("")}>
                        <X size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="filter-bar">
                  <div className="filter-controls">
                    <SlidersHorizontal size={16} />
                    <select
                      aria-label="Загрузчик"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="">Все загрузчики</option>
                      {["Fabric", "Forge", "NeoForge", "Quilt"].map((x) => (
                        <option key={x} value={x.toLowerCase()}>
                          {x}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Версия Minecraft"
                      value={game}
                      onChange={(e) => setGame(e.target.value)}
                    >
                      <option value="">Все версии Minecraft</option>
                      {[
                        "1.21.11",
                        "1.21.10",
                        "1.21.8",
                        "1.21.5",
                        "1.21.4",
                        "1.21.1",
                        "1.20.1",
                        "1.19.2",
                        "1.18.2",
                        "1.16.5",
                        "1.12.2",
                      ].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </div>
                  <select
                    aria-label="Сортировка"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="downloads">По популярности</option>
                    <option value="newest">Сначала новые</option>
                  </select>
                </div>
                {catLoading ? (
                  <div className="catalog-grid">
                    {Array.from({ length: 6 }, (_, n) => (
                      <div className="skeleton" key={n} />
                    ))}
                  </div>
                ) : catError ? (
                  <Empty icon={Globe2} title="Каталог пока недоступен">
                    <p>{catError}</p>
                    <button
                      className="button primary"
                      onClick={() => changePage("settings")}
                    >
                      Открыть настройки
                    </button>
                  </Empty>
                ) : catalog.length ? (
                  <>
                    <div className="result-count">
                      Найдено {format(total)} сборок{" "}
                      <span>· Выбери то, что вдохновляет</span>
                    </div>
                    <div className="catalog-grid">
                      {catalog.map((p) => (
                        <PackCard key={p.id} p={p} onInstall={openInstall} />
                      ))}
                    </div>
                    <div className="pagination">
                      <button
                        className="button secondary"
                        disabled={!offset}
                        onClick={() => {
                          setOffset(Math.max(0, offset - 24));
                          window.scrollTo(0, 0);
                        }}
                      >
                        Назад
                      </button>
                      <span>Страница {Math.floor(offset / 24) + 1}</span>
                      <button
                        className="button secondary"
                        disabled={offset + 24 >= total}
                        onClick={() => {
                          setOffset(offset + 24);
                          window.scrollTo(0, 0);
                        }}
                      >
                        Дальше <ArrowRight size={14} />
                      </button>
                    </div>
                  </>
                ) : (
                  <Empty icon={Search} title="Ничего не нашлось">
                    <p>Попробуй другое название или убери фильтры.</p>
                    <button
                      className="button secondary"
                      onClick={() => {
                        setQuery("");
                        setGame("");
                        setFilter("");
                      }}
                    >
                      Сбросить фильтры
                    </button>
                  </Empty>
                )}
              </>
            )}
            {page === "downloads" && (
              <>
                <div className="page-heading">
                  <div className="eyebrow">ПОЧТИ ГОТОВО К ПРИКЛЮЧЕНИЯМ</div>
                  <h1>
                    Загрузки<span className="heading-dot">.</span>
                  </h1>
                  <p>
                    Сборки устанавливаются в собственные папки и не мешают друг
                    другу.
                  </p>
                </div>
                {!data.jobs.length ? (
                  <Empty icon={Download} title="Все спокойно">
                    <p>Здесь появится прогресс установки твоих модпаков.</p>
                    <button
                      className="button primary"
                      onClick={() => changePage("catalog")}
                    >
                      Найти модпак <ArrowUpRight size={16} />
                    </button>
                  </Empty>
                ) : (
                  <div className="download-list">
                    {data.jobs.map((j) => (
                      <div className="download-row" key={j.id}>
                        <div className={"download-icon " + j.status}>
                          {j.status === "complete" ? (
                            <Check size={24} />
                          ) : j.status === "error" ? (
                            <AlertCircle size={24} />
                          ) : (
                            <Download size={24} />
                          )}
                        </div>
                        <div className="download-detail">
                          <div>
                            <h3>{j.name}</h3>
                            <span>
                              {j.status === "complete"
                                ? "Установлено"
                                : j.status === "error"
                                  ? "Ошибка"
                                  : j.progress + "%"}
                            </span>
                          </div>
                          <p>{j.detail}</p>
                          <div className={"progress " + j.status}>
                            <div style={{ width: j.progress + "%" }} />
                          </div>
                        </div>
                        {j.status === "complete" && (
                          <button
                            className="button secondary"
                            onClick={() => changePage("library")}
                          >
                            В библиотеку <ArrowRight size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
            {page === "servers" && (
              <>
                <div className="page-heading with-action">
                  <div>
                    <div className="eyebrow">ЛУЧШЕ ВМЕСТЕ</div>
                    <h1>
                      Мои серверы<span className="heading-dot">.</span>
                    </h1>
                    <p>Твоя сборка. Твои правила. Ваш общий мир.</p>
                  </div>
                  <button
                    className="button primary"
                    onClick={() => setModal({ type: "server" })}
                  >
                    <Plus size={17} /> Создать сервер
                  </button>
                </div>
                {!data.servers.length ? (
                  <div className="server-welcome">
                    <div className="server-welcome-art">
                      <Server size={64} />
                      <span />
                      <i />
                    </div>
                    <h2>Пригласи друзей в свой мир</h2>
                    <p>
                      Aurora создаст отдельный сервер на основе установленной
                      сборки.
                      <br />
                      Моды и настройки будут скопированы автоматически.
                    </p>
                    <button
                      className="button primary"
                      onClick={() => setModal({ type: "server" })}
                    >
                      <Plus size={17} /> Создать локальный сервер
                    </button>
                    <div className="server-features">
                      <span>
                        <FolderOpen size={16} /> Отдельная папка
                      </span>
                      <span>
                        <Terminal size={16} /> Живая консоль
                      </span>
                      <span>
                        <ShieldCheck size={16} /> Твои миры в безопасности
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="server-tabs">
                      {data.servers.map((s) => (
                        <button
                          className={s.id === server?.id ? "selected" : ""}
                          key={s.id}
                          onClick={() => setActiveServer(s.id)}
                        >
                          <i className={s.status} />
                          {s.name}
                        </button>
                      ))}
                    </div>
                    {server && (
                      <>
                        <div className="server-overview">
                          <div className="server-title">
                            <div className="server-symbol">
                              <Server size={30} />
                            </div>
                            <div>
                              <h2>{server.name}</h2>
                              <span className={"status " + server.status}>
                                <i />
                                {server.status === "running"
                                  ? "Работает"
                                  : server.status === "preparing"
                                    ? "Подготовка файлов"
                                    : "Остановлен"}
                              </span>
                            </div>
                          </div>
                          <div className="server-actions">
                            <button
                              className="icon-button"
                              title="Открыть папку сервера"
                              onClick={() => openFolder("server", server.id)}
                            >
                              <FolderOpen size={18} />
                            </button>
                            <button
                              className="button secondary"
                              onClick={() => {
                                navigator.clipboard.writeText(
                                  "localhost:" + server.port,
                                );
                                notify("Адрес скопирован");
                              }}
                            >
                              <Copy size={15} /> localhost:{server.port}
                            </button>
                            <button
                              className={
                                "button " +
                                (server.status === "running"
                                  ? "danger"
                                  : "primary")
                              }
                              disabled={
                                busy ||
                                server.status === "preparing" ||
                                (!server.prepared &&
                                  server.status !== "running")
                              }
                              onClick={() =>
                                act(
                                  () =>
                                    api(
                                      `/servers/${server.id}/${server.status === "running" ? "stop" : "start"}`,
                                      {},
                                    ),
                                  server.status === "running"
                                    ? "Отправлена команда остановки"
                                    : "Java-процесс запущен. Готовность сервера появится в консоли.",
                                )
                              }
                            >
                              {server.status === "running" ? (
                                <Square size={15} />
                              ) : (
                                <Play size={15} />
                              )}{" "}
                              {server.status === "running"
                                ? "Остановить"
                                : "Запустить"}
                            </button>
                          </div>
                        </div>
                        <div className="stat-grid">
                          <div>
                            <Cpu size={18} />
                            <span>Выделенная память</span>
                            <strong>
                              {server.memory / 1024} <small>ГБ</small>
                            </strong>
                          </div>
                          <div>
                            <Box size={18} />
                            <span>Сборка</span>
                            <strong>
                              {
                                data.instances.find(
                                  (i) => i.id === server.instanceId,
                                )?.name
                              }
                            </strong>
                          </div>
                          <div>
                            <Globe2 size={18} />
                            <span>Слоты игроков</span>
                            <strong>
                              {server.maxPlayers} <small>максимум</small>
                            </strong>
                          </div>
                          <div>
                            <SlidersHorizontal size={18} />
                            <span>Сложность</span>
                            <strong>
                              {
                                {
                                  normal: "Нормальная",
                                  easy: "Легкая",
                                  hard: "Сложная",
                                  peaceful: "Мирная",
                                }[server.difficulty]
                              }
                            </strong>
                          </div>
                        </div>
                        {server.error && (
                          <div className="error-banner">
                            <AlertCircle size={16} />
                            {server.error}
                          </div>
                        )}
                        <div className="console-panel">
                          <div className="console-heading">
                            <span>
                              <Terminal size={17} /> Консоль сервера <i />
                            </span>
                            <button
                              title="Обновить журнал"
                              className="icon-button"
                              onClick={() =>
                                api("/logs/" + server.id).then(setLogs)
                              }
                            >
                              <RefreshCw size={15} />
                            </button>
                          </div>
                          <div className="console-output">
                            {logs.length ? (
                              logs.map((l, n) => (
                                <div key={n}>
                                  <time>
                                    {new Date(l.time).toLocaleTimeString("ru")}
                                  </time>
                                  <span
                                    className={
                                      /ошибка|error|exception/i.test(l.text)
                                        ? "log-error"
                                        : ""
                                    }
                                  >
                                    {l.text}
                                  </span>
                                </div>
                              ))
                            ) : (
                              <div className="console-placeholder">
                                Ожидание событий сервера…
                              </div>
                            )}
                          </div>
                          <form
                            className="command-input"
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const result = await act(() =>
                                api(`/servers/${server.id}/command`, {
                                  command,
                                }),
                              );
                              if (result) setCommand("");
                            }}
                          >
                            <ChevronRight size={17} />
                            <input
                              aria-label="Команда сервера"
                              disabled={server.status !== "running"}
                              placeholder={
                                server.status === "running"
                                  ? "Введите команду, например: list"
                                  : "Запустите сервер, чтобы отправлять команды"
                              }
                              value={command}
                              onChange={(e) => setCommand(e.target.value)}
                            />
                            <button
                              disabled={
                                server.status !== "running" || !command.trim()
                              }
                            >
                              <Send size={16} />
                            </button>
                          </form>
                        </div>
                        <div className="server-bottom">
                          <span>
                            <Info size={14} /> Для друзей из интернета
                            потребуется проброс порта {server.port} на роутере.
                          </span>
                          <button
                            className="text-button muted"
                            disabled={server.status !== "stopped"}
                            onClick={() =>
                              setModal({ type: "deleteServer", server })
                            }
                          >
                            <Trash2 size={14} /> Удалить сервер
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}
            {page === "mods" &&
              data.instances.find((i) => i.id === modsInstanceId) && (
                <ModsPage
                  key={modsInstanceId}
                  instance={data.instances.find((i) => i.id === modsInstanceId)}
                  onBack={() => changePage("library")}
                  onChanged={refresh}
                  notify={notify}
                />
              )}
            {page === "settings" && (
              <SettingsPage
                settings={data.settings}
                onSave={(s) =>
                  act(() => api("/settings", s), "Настройки сохранены")
                }
                onSync={() =>
                  act(
                    () => api("/sync-servers", {}),
                    (r) => `Добавлено записей: ${r.count}`,
                  )
                }
                busy={busy}
                notify={notify}
              />
            )}
          </motion.main>
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {toast && (
          <motion.div
            key="toast"
            className="toast"
            initial={{ opacity: 0, y: reduceMotion ? 0 : 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduceMotion ? 0 : 6 }}
            transition={{ duration: reduceMotion ? 0 : 0.2 }}
          >
            <Info size={18} />
            <span>{toast}</span>
            <button onClick={() => setToast("")}>
              <X size={15} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {modal && (
          <motion.div
            key="modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18 }}
            className="modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget && !busy) setModal(null);
            }}
          >
            <motion.div
              initial={{
                opacity: 0,
                y: reduceMotion ? 0 : 14,
                scale: reduceMotion ? 1 : 0.98,
              }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                y: reduceMotion ? 0 : 8,
                scale: reduceMotion ? 1 : 0.99,
              }}
              transition={{
                duration: reduceMotion ? 0 : 0.23,
                ease: [0.22, 1, 0.36, 1],
              }}
              className={"modal " + (modal.type === "logs" ? "wide" : "")}
              role="dialog"
              aria-modal="true"
            >
              <button
                className="modal-close icon-button"
                aria-label="Закрыть"
                onClick={() => setModal(null)}
              >
                <X size={19} />
              </button>
              {modal.type === "create" && (
                <>
                  <div className="modal-symbol">
                    <Box size={27} />
                  </div>
                  <h2>Новая история</h2>
                  <p className="modal-description">
                    Создай чистую сборку Minecraft. У каждой сборки будут
                    собственные моды, настройки и миры.
                  </p>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      const r = await act(
                        () => api("/instances", Object.fromEntries(f)),
                        "Сборка создана",
                      );
                      if (r) setModal(null);
                    }}
                  >
                    <label>
                      Название сборки
                      <input
                        required
                        name="name"
                        placeholder="Например, Мой уютный мир"
                        maxLength={80}
                      />
                    </label>
                    <label>
                      Версия Minecraft
                      <input
                        required
                        name="minecraft"
                        defaultValue="1.21.1"
                        placeholder="1.21.1"
                      />
                    </label>
                    <div className="info-box">
                      <Leaf size={17} />
                      <span>
                        Начнем с Vanilla. Готовую сборку с модами можно
                        установить из каталога.
                      </span>
                    </div>
                    <button className="button primary full" disabled={busy}>
                      {busy ? (
                        <Loader2 size={17} className="spin" />
                      ) : (
                        <Plus size={17} />
                      )}
                      Создать сборку
                    </button>
                  </form>
                </>
              )}
              {modal.type === "install" && (
                <>
                  <div className="install-header">
                    {modal.project.icon ? (
                      <img src={modal.project.icon} alt="" />
                    ) : (
                      <Box size={40} />
                    )}
                    <div className="eyebrow">{modal.project.source}</div>
                    <h2>{modal.project.name}</h2>
                    <p>{modal.project.description}</p>
                  </div>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const r = await act(
                        () =>
                          api("/install", {
                            project: modal.project,
                            versionId: selectedVersion,
                            name: installName,
                          }),
                        "Установка добавлена в очередь",
                      );
                      if (r) {
                        setModal(null);
                        changePage("downloads");
                      }
                    }}
                  >
                    <label>
                      Название в библиотеке
                      <input
                        required
                        value={installName}
                        maxLength={80}
                        onChange={(e) => setInstallName(e.target.value)}
                      />
                    </label>
                    <label>
                      Версия модпака
                      <select
                        value={selectedVersion}
                        onChange={(e) => setSelectedVersion(e.target.value)}
                      >
                        {versionLoading ? (
                          <option>Получаем версии…</option>
                        ) : (
                          versions.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} · {v.game}
                            </option>
                          ))
                        )}
                      </select>
                    </label>
                    {versionError && (
                      <div className="error-banner">{versionError}</div>
                    )}
                    <div className="info-box">
                      <FolderOpen size={18} />
                      <span>
                        Установим в отдельную папку. Другие сборки останутся на
                        месте.
                      </span>
                    </div>
                    <button
                      disabled={busy || !selectedVersion}
                      className="button primary full"
                    >
                      <Download size={17} />
                      {busy ? "Добавляем…" : "Установить сборку"}
                    </button>
                  </form>
                </>
              )}
              {modal.type === "server" && (
                <>
                  <div className="modal-symbol">
                    <Server size={27} />
                  </div>
                  <h2>Мир для своей компании</h2>
                  <p className="modal-description">
                    Создадим отдельный сервер с совместимыми модами из твоей
                    сборки.
                  </p>
                  {!data.instances.length ? (
                    <>
                      <div className="info-box">
                        <Info size={17} />
                        <span>
                          Сначала установи или создай хотя бы одну сборку.
                        </span>
                      </div>
                      <button
                        className="button primary full"
                        onClick={() => {
                          setModal(null);
                          changePage("catalog");
                        }}
                      >
                        Открыть каталог <ArrowRight size={16} />
                      </button>
                    </>
                  ) : (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const f = Object.fromEntries(
                          new FormData(e.currentTarget),
                        );
                        const r = await act(
                          () =>
                            api("/servers", { ...f, eula: f.eula === "on" }),
                          "Сервер создается. Прогресс появится в консоли.",
                        );
                        if (r) {
                          setActiveServer(r.id);
                          setModal(null);
                          changePage("servers");
                        }
                      }}
                    >
                      <label>
                        На основе сборки
                        <select
                          name="instanceId"
                          defaultValue={
                            modal.instanceId || data.instances[0]?.id
                          }
                        >
                          {data.instances.map((i) => (
                            <option key={i.id} value={i.id}>
                              {i.name} · {i.loader} {i.minecraft}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Название сервера
                        <input
                          name="name"
                          required
                          defaultValue="Наш общий мир"
                          maxLength={80}
                        />
                      </label>
                      <div className="form-columns">
                        <label>
                          Порт
                          <input
                            type="number"
                            name="port"
                            required
                            min="1024"
                            max="65535"
                            defaultValue={25565 + data.servers.length}
                          />
                        </label>
                        <label>
                          Память
                          <select name="memory" defaultValue="4096">
                            <option value="2048">2 ГБ</option>
                            <option value="4096">4 ГБ</option>
                            <option value="6144">6 ГБ</option>
                            <option value="8192">8 ГБ</option>
                          </select>
                        </label>
                      </div>
                      <div className="form-columns">
                        <label>
                          Максимум игроков
                          <input
                            type="number"
                            name="maxPlayers"
                            required
                            min="1"
                            max="100"
                            defaultValue="20"
                          />
                        </label>
                        <label>
                          Сложность
                          <select name="difficulty" defaultValue="normal">
                            <option value="peaceful">Мирная</option>
                            <option value="easy">Легкая</option>
                            <option value="normal">Нормальная</option>
                            <option value="hard">Сложная</option>
                          </select>
                        </label>
                      </div>
                      <div className="info-box">
                        <Info size={17} />
                        <span>
                          Клиентские моды исключаются по метаданным Modrinth и
                          Fabric. Для Forge и CurseForge иногда потребуется
                          ручная проверка модов. Quilt-серверы пока не
                          поддержаны.
                        </span>
                      </div>
                      <label className="checkbox-row">
                        <input type="checkbox" required name="eula" />
                        <span>
                          Я принимаю{" "}
                          <a
                            href="https://www.minecraft.net/eula"
                            target="_blank"
                            rel="noreferrer"
                          >
                            EULA Minecraft
                          </a>
                        </span>
                      </label>
                      <button className="button primary full" disabled={busy}>
                        <Server size={17} />
                        {busy ? "Создаем…" : "Создать локальный сервер"}
                      </button>
                    </form>
                  )}
                </>
              )}
              {modal.type === "instance" && (
                <>
                  <div className="modal-symbol">
                    <Box size={27} />
                  </div>
                  <h2>{modal.instance.name}</h2>
                  <p className="modal-description">
                    Minecraft {modal.instance.minecraft} ·{" "}
                    {modal.instance.loader} {modal.instance.loaderVersion}
                  </p>
                  <div className="instance-options">
                    <button
                      className="button primary full"
                      onClick={() => openMods(modal.instance)}
                    >
                      <Box size={17} />
                      Управлять модами
                      <ArrowRight size={16} />
                    </button>
                    <button
                      className="button secondary full"
                      onClick={() => openFolder("instance", modal.instance.id)}
                    >
                      <FolderOpen size={17} /> Открыть папку сборки{" "}
                      <ArrowUpRight size={16} />
                    </button>
                    <button
                      className="button secondary full"
                      onClick={() =>
                        setModal({
                          type: "server",
                          instanceId: modal.instance.id,
                        })
                      }
                    >
                      <Server size={17} /> Создать сервер из сборки{" "}
                      <ArrowRight size={16} />
                    </button>
                    <button
                      className="button secondary full"
                      onClick={() => {
                        setLogId(modal.instance.id);
                        setModal({ type: "logs", instance: modal.instance });
                      }}
                    >
                      <Terminal size={17} /> Журнал запуска{" "}
                      <ArrowRight size={16} />
                    </button>
                    <button
                      className="button danger full"
                      disabled={
                        modal.instance.running || modal.instance.launching
                      }
                      onClick={() =>
                        setModal({
                          type: "deleteInstance",
                          instance: modal.instance,
                        })
                      }
                    >
                      <Trash2 size={17} /> Удалить сборку
                    </button>
                  </div>
                </>
              )}
              {modal.type === "logs" && (
                <>
                  <h2>Журнал · {modal.instance.name}</h2>
                  <div className="console-output modal-logs">
                    {logs.length ? (
                      logs.map((l, n) => (
                        <div key={n}>
                          <time>
                            {new Date(l.time).toLocaleTimeString("ru")}
                          </time>
                          <span>{l.text}</span>
                        </div>
                      ))
                    ) : (
                      <p>Запусти сборку, чтобы увидеть журнал.</p>
                    )}
                  </div>
                </>
              )}
              {["deleteInstance", "deleteServer"].includes(modal.type) && (
                <>
                  <div className="modal-symbol danger">
                    <Trash2 size={26} />
                  </div>
                  <h2>
                    Удалить{" "}
                    {modal.type === "deleteServer" ? "сервер" : "сборку"}?
                  </h2>
                  <p className="modal-description">
                    «{(modal.instance || modal.server).name}» и все файлы,
                    включая сохраненные миры, будут удалены без возможности
                    восстановления.
                  </p>
                  <div className="form-columns">
                    <button
                      className="button secondary"
                      onClick={() => setModal(null)}
                    >
                      Отмена
                    </button>
                    <button
                      disabled={busy}
                      className="button danger"
                      onClick={async () => {
                        const r = await act(
                          () =>
                            api(
                              `/${modal.type === "deleteServer" ? "servers" : "instances"}/${(modal.instance || modal.server).id}`,
                              null,
                              "DELETE",
                            ),
                          "Удалено",
                        );
                        if (r) setModal(null);
                      }}
                    >
                      Удалить файлы
                    </button>
                  </div>
                </>
              )}
              {modal.type === "account" && (
                <AccountPanel
                  account={data.account}
                  desktop={data.capabilities?.microsoftLogin}
                  username={data.settings.username}
                  onLogin={async () => {
                    await api("/auth/login", {});
                    await refresh();
                    setModal(null);
                    notify("Microsoft подключен");
                  }}
                  onLogout={async () => {
                    await api("/auth/logout", {});
                    await refresh();
                    setModal(null);
                    notify("Вы вышли из Microsoft");
                  }}
                  onLocalProfile={async (username) => {
                    await api("/profile/local", { username });
                    await refresh();
                    setModal(null);
                    notify("Локальный профиль сохранен");
                  }}
                />
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
function SettingsPage({ settings, onSave, onSync, busy, notify }) {
  const [form, setForm] = useState(() => ({
      ...settings,
      globalServers: [...(settings.globalServers || [])],
    })),
    [newName, setNewName] = useState(""),
    [newAddress, setNewAddress] = useState(""),
    [java, setJava] = useState(null),
    [key, setKey] = useState(""),
    [changeKey, setChangeKey] = useState(false),
    [dirty, setDirty] = useState(false);
  const update = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    setDirty(true);
  };
  const save = async () => {
    const result = await onSave({
      ...form,
      ...(changeKey ? { curseforgeKey: key } : {}),
    });
    if (result) {
      setDirty(false);
      setChangeKey(false);
      setKey("");
    }
    return result;
  };
  return (
    <>
      <div className="page-heading">
        <div className="eyebrow">ВСЕ ПОД ТВОИМ КОНТРОЛЕМ</div>
        <h1>
          Настройки<span className="heading-dot">.</span>
        </h1>
        <p>Один раз настроить. Каждый раз наслаждаться.</p>
      </div>
      <div className="settings-layout">
        <div className="settings-card">
          <div className="settings-title">
            <div className="settings-icon">
              <Cpu size={21} />
            </div>
            <div>
              <h2>Игра и Java</h2>
              <p>Ресурсы для твоих миров</p>
            </div>
          </div>
          <label className="range-label">
            Оперативная память{" "}
            <strong>{(form.memory || 4096) / 1024} ГБ</strong>
          </label>
          <input
            className="memory-range"
            type="range"
            min="1024"
            max="16384"
            step="1024"
            value={form.memory || 4096}
            onChange={(e) => update("memory", Number(e.target.value))}
          />
          <div className="range-scale">
            <span>1 ГБ</span>
            <span>Для большинства сборок достаточно 4–6 ГБ</span>
            <span>16 ГБ</span>
          </div>
          <label>
            Путь к Java
            <div className="input-action">
              <input
                value={form.javaPath || "java"}
                onChange={(e) => update("javaPath", e.target.value)}
              />
              <button
                className="button secondary"
                onClick={async () => {
                  if (dirty) {
                    notify(
                      "Сначала сохраните настройки, чтобы проверить выбранный путь",
                    );
                    return;
                  }
                  try {
                    setJava(await api("/java"));
                  } catch (e) {
                    notify(e.message);
                  }
                }}
              >
                Проверить
              </button>
            </div>
          </label>
          {java && (
            <div className={"java-result " + (java.ok ? "good" : "bad")}>
              {java.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{java.version}</span>
            </div>
          )}
          <p className="field-note">
            Java 21 для Minecraft 1.20.5–1.21.x, Java 17 для 1.18–1.20.4, Java 8
            для старых сборок.
          </p>
          <label>
            Имя локального профиля
            <input
              value={form.username || ""}
              maxLength={16}
              onChange={(e) => update("username", e.target.value)}
            />
          </label>
        </div>
        <div className="settings-card auto-servers">
          <div className="settings-title">
            <div className="settings-icon">
              <Globe2 size={21} />
            </div>
            <div>
              <h2>Твои серверы — в каждой сборке</h2>
              <p>Не вводи один и тот же адрес снова</p>
            </div>
            <button
              aria-label="Автодобавление серверов"
              aria-checked={!!form.autoServers}
              role="switch"
              className={"toggle " + (form.autoServers ? "on" : "")}
              onClick={() => update("autoServers", !form.autoServers)}
            >
              <span />
            </button>
          </div>
          <p className="setting-description">
            Эти серверы автоматически появятся в сетевой игре при установке и
            запуске любой сборки. Твои существующие серверы сохранятся.
          </p>
          <div className="global-server-list">
            {form.globalServers?.length ? (
              form.globalServers.map((s, n) => (
                <div className="global-server" key={n}>
                  <div className="global-server-icon">
                    <Server size={18} />
                  </div>
                  <div>
                    <strong>{s.name}</strong>
                    <span>{s.address}</span>
                  </div>
                  <button
                    title="Убрать из автодобавления"
                    className="icon-button"
                    onClick={() =>
                      update(
                        "globalServers",
                        form.globalServers.filter((_, i) => i !== n),
                      )
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))
            ) : (
              <div className="no-global">
                <Globe2 size={22} />
                <span>Добавь любимый сервер — мы запомним его адрес.</span>
              </div>
            )}
          </div>
          <form
            className="add-global-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!newName.trim() || !newAddress.trim()) return;
              update("globalServers", [
                ...(form.globalServers || []),
                { name: newName.trim(), address: newAddress.trim() },
              ]);
              setNewName("");
              setNewAddress("");
            }}
          >
            <input
              aria-label="Название общего сервера"
              placeholder="Название сервера"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <input
              aria-label="Адрес общего сервера"
              placeholder="play.example.com:25565"
              required
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
            />
            <button className="button secondary" title="Добавить сервер">
              <Plus size={18} />
            </button>
          </form>
          <div className="sync-row">
            <span>
              Удаление из списка не удаляет сервер из уже созданных сборок.
            </span>
            <button
              className="text-button"
              disabled={busy || dirty}
              onClick={onSync}
            >
              <RefreshCw size={14} /> Применить ко всем
            </button>
          </div>
        </div>
        <div className="settings-card">
          <div className="settings-title">
            <div className="settings-icon curseforge">
              <Download size={21} />
            </div>
            <div>
              <h2>Подключение CurseForge</h2>
              <p>Еще больше модпаков и возможностей</p>
            </div>
            <span
              className={
                "key-status " + (settings.hasCurseforgeKey ? "connected" : "")
              }
            >
              {settings.hasCurseforgeKey ? "Подключен" : "Нужен API-ключ"}
            </span>
          </div>
          <label>
            API-ключ
            <div className="input-action">
              <input
                type="password"
                autoComplete="off"
                placeholder={
                  settings.hasCurseforgeKey
                    ? "Ключ сохранен. Введи новый для замены"
                    : "Вставь свой API-ключ CurseForge"
                }
                value={key}
                onChange={(e) => {
                  setKey(e.target.value);
                  setChangeKey(true);
                  setDirty(true);
                }}
              />
              {settings.hasCurseforgeKey && (
                <button
                  className="button secondary"
                  onClick={() => {
                    setKey("");
                    setChangeKey(true);
                    setDirty(true);
                  }}
                >
                  Удалить ключ
                </button>
              )}
            </div>
          </label>
          <p className="field-note">
            Ключ хранится локально и используется только для запросов к
            CurseForge.{" "}
            <a
              href="https://console.curseforge.com/"
              target="_blank"
              rel="noreferrer"
            >
              Получить ключ <ArrowUpRight size={12} />
            </a>
          </p>
        </div>
        <div className="save-bar">
          <span>
            {dirty ? (
              <>
                <i />
                Есть несохраненные изменения
              </>
            ) : (
              <>
                <Check size={15} />
                Все настройки сохранены
              </>
            )}
          </span>
          <button
            className="button primary"
            disabled={busy || !dirty}
            onClick={save}
          >
            <Check size={17} />
            Сохранить настройки
          </button>
        </div>
        <div className="about-aurora">
          <Aurora small />
          <span>
            AuroraLauncher <b>0.1.4</b> · Сделано для твоих приключений
          </span>
          <span>Не является официальным продуктом Mojang или Microsoft.</span>
        </div>
      </div>
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <MotionConfig reducedMotion="user">
    <App />
  </MotionConfig>,
);
