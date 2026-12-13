import React, { useEffect, useState } from "react";
import { Plus, Loader2, Info } from "lucide-react";
import api from "./api.js";
export default function CreateInstanceForm({ busy, onCreate }) {
  const [minecraft, setMinecraft] = useState("1.21.1"),
    [loader, setLoader] = useState("Vanilla"),
    [versions, setVersions] = useState([]),
    [version, setVersion] = useState(""),
    [loading, setLoading] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setVersions([]);
    setVersion("");
    setError("");
    setLoading(loader !== "Vanilla");
    if (loader === "Vanilla") return () => c.abort();
    const timer = setTimeout(
      () =>
        api(
          "/loaders?" + new URLSearchParams({ minecraft, loader }),
          undefined,
          undefined,
          c.signal,
        )
          .then((list) => {
            setVersions(list);
            setVersion((list.find((v) => v.stable) || list[0])?.version || "");
          })
          .catch((e) => {
            if (e.name !== "AbortError") setError(e.message);
          })
          .finally(() => {
            if (!c.signal.aborted) setLoading(false);
          }),
      300,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [minecraft, loader]);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        await onCreate({
          name: new FormData(e.currentTarget).get("name"),
          minecraft,
          loader,
          loaderVersion: loader === "Vanilla" ? null : version,
        });
      }}
    >
      <label>
        Название сборки
        <input
          required
          name="name"
          placeholder="Например, Мой уютный мир"
          maxLength={80}
          disabled={busy}
        />
      </label>
      <label>
        Версия Minecraft
        <input
          required
          name="minecraft"
          value={minecraft}
          onChange={(e) => setMinecraft(e.target.value)}
          placeholder="1.21.1"
          disabled={busy}
        />
      </label>
      <label>
        Загрузчик
        <select
          aria-label="Загрузчик новой сборки"
          value={loader}
          onChange={(e) => setLoader(e.target.value)}
          disabled={busy}
        >
          {["Vanilla", "Fabric", "Forge", "NeoForge", "Quilt"].map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      {loader !== "Vanilla" && (
        <label>
          Версия {loader}
          <select
            aria-label="Версия загрузчика новой сборки"
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            disabled={busy || loading || !versions.length}
          >
            {!versions.length ? (
              <option value="">
                {loading
                  ? "Получаем совместимые версии…"
                  : "Нет совместимых версий"}
              </option>
            ) : (
              versions.map((v) => (
                <option key={v.version} value={v.version}>
                  {v.version}
                  {v.stable ? "" : " · тестовая"}
                </option>
              ))
            )}
          </select>
        </label>
      )}
      {error && (
        <p className="loader-error" role="alert">
          {error}
        </p>
      )}
      <div className="info-box">
        <Info size={17} />
        <span>
          {loader === "Vanilla"
            ? "Чистая Minecraft без модов. Ресурспаки можно добавлять сразу."
            : `Файлы ${loader} установятся при первом запуске. Моды можно добавлять сразу после создания сборки.`}
        </span>
      </div>
      <button
        className="button primary full"
        disabled={busy || loading || (loader !== "Vanilla" && !version)}
      >
        {busy ? <Loader2 size={17} className="spin" /> : <Plus size={17} />}
        Создать сборку
      </button>
    </form>
  );
}
