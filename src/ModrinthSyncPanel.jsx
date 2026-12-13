import React, { useEffect, useState } from "react";
import {
  RefreshCw,
  Link2,
  Package,
  ArrowRight,
  Plus,
  Minus,
  ShieldCheck,
  AlertCircle,
  Check,
  Loader2,
  Info,
} from "lucide-react";
import api from "./api.js";
export default function ModrinthSyncPanel({
  instance,
  mods,
  blocked,
  onRun,
  onUpdates,
}) {
  const base = "/instances/" + instance.id + "/mods/sync";
  const [pack, setPack] = useState(null),
    [loading, setLoading] = useState(true),
    [packError, setPackError] = useState(""),
    [version, setVersion] = useState(""),
    [plan, setPlan] = useState(null),
    [replaceLocal, setReplaceLocal] = useState(false),
    [scan, setScan] = useState(null),
    [applied, setApplied] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setPackError("");
    setPlan(null);
    api(base + "/pack", undefined, undefined, controller.signal)
      .then((result) => {
        setPack(result);
        setVersion(
          (result.versions.find((v) => v.release) || result.versions[0])?.id ||
            "",
        );
      })
      .catch((e) => {
        if (e.name !== "AbortError") setPackError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [
    instance.id,
    instance.projectId,
    instance.versionId,
    instance.loaderVersion,
  ]);
  async function recognize() {
    const result = await onRun(
      "Сопоставляем JAR-файлы с проектами Modrinth…",
      () => api(base + "/recognize", {}),
      (r) => `Найдено в Modrinth: ${r.matched} из ${r.total}`,
    );
    if (result) {
      setScan(result);
      setPlan(null);
    }
  }
  async function compare() {
    setApplied(null);
    setReplaceLocal(false);
    const result = await onRun("Сравниваем сборку с манифестом Modrinth…", () =>
      api(base + "/preview", { versionId: version }),
    );
    if (result) setPlan(result);
  }
  async function apply() {
    const result = await onRun(
      "Синхронизируем моды с выбранной версией модпака…",
      () =>
        api(base + "/apply", {
          token: plan.token,
          replaceLocalChanges: replaceLocal,
        }),
      (r) => `Сборка синхронизирована: ${r.version.name}`,
    );
    if (result) {
      setApplied(result);
      setPlan(null);
      setReplaceLocal(false);
    }
  }
  return (
    <div className="modrinth-sync-panel">
      <section className="sync-card">
        <div className="sync-card-heading">
          <div className="settings-icon">
            <Link2 size={22} />
          </div>
          <div>
            <span className="eyebrow">ПРИВЯЗКА ФАЙЛОВ</span>
            <h2>Твои моды — на связи с Modrinth</h2>
          </div>
          <span className="sync-service-badge">
            <i />
            Modrinth
          </span>
        </div>
        <p className="sync-description">
          Сопоставим установленные JAR-файлы с проектами и версиями Modrinth по
          контрольным суммам. Подходит для собственных сборок, импортированных
          модпаков и модов CurseForge. Файлы модов не загружаются на сайт.
        </p>
        <div className="sync-card-actions">
          <button
            className="button primary"
            disabled={blocked || !mods.length}
            onClick={recognize}
          >
            <RefreshCw size={16} />
            Связать моды с Modrinth
          </button>
          <span>После привязки доступны обычные обновления модов.</span>
        </div>
        {scan && (
          <div className="sync-scan-result" role="status">
            <div className="sync-summary">
              <span>
                <strong>{scan.matched}</strong>распознано
              </span>
              <span>
                <strong>{scan.linked}</strong>новых привязок
              </span>
              <span>
                <strong>{scan.unmatched.length}</strong>не найдено
              </span>
            </div>
            {scan.unmatched.length > 0 && (
              <details>
                <summary>Нераспознанные файлы</summary>
                <ul>
                  {scan.unmatched.map((m) => (
                    <li key={m.filename}>
                      <strong>{m.name}</strong>
                      <span>{m.filename}</span>
                    </li>
                  ))}
                </ul>
                <p className="field-note">
                  Если точного файла нет в каталоге, Aurora не привязывает его
                  по похожему названию.
                </p>
              </details>
            )}
            <button
              className="text-button"
              disabled={blocked || !scan.matched}
              onClick={onUpdates}
            >
              Проверить обновления распознанных модов
              <ArrowRight size={14} />
            </button>
          </div>
        )}
      </section>
      <section className="sync-card">
        <div className="sync-card-heading">
          <div className="settings-icon">
            <Package size={23} />
          </div>
          <div>
            <span className="eyebrow">СОСТАВ МОДПАКА</span>
            <h2>Синхронизация с исходной сборкой</h2>
          </div>
        </div>
        <p className="sync-description">
          Приведи моды к составу выбранной версии модпака Modrinth: добавим
          новые, заменим изменившиеся и уберем исключенные автором. Сначала
          покажем полный список изменений.
        </p>
        {loading ? (
          <div className="sync-loading">
            <Loader2 className="spin" size={17} />
            Получаем версии исходного модпака…
          </div>
        ) : packError ? (
          <div className="info-box">
            <AlertCircle size={17} />
            <span>{packError}</span>
          </div>
        ) : !pack?.available ? (
          <div className="info-box">
            <Info size={17} />
            <span>
              Эта сборка не установлена из модпака Modrinth. Можно связать
              отдельные моды выше и обновлять их в обычном режиме.
            </span>
          </div>
        ) : (
          <>
            <div className="sync-pack-source">
              {pack.project.icon ? (
                <img src={pack.project.icon} alt="" />
              ) : (
                <Package size={25} />
              )}
              <div>
                <strong>{pack.project.name}</strong>
                <span>
                  Minecraft {instance.minecraft} · {instance.loader} · текущая
                  версия{" "}
                  {pack.versions.find((v) => v.id === pack.currentVersion)
                    ?.name || pack.currentVersion}
                </span>
              </div>
            </div>
            <div className="sync-version-controls">
              <label>
                Состав из версии модпака
                <select
                  aria-label="Версия модпака для синхронизации"
                  value={version}
                  disabled={blocked || !pack.versions.length}
                  onChange={(e) => {
                    setVersion(e.target.value);
                    setPlan(null);
                    setReplaceLocal(false);
                    setApplied(null);
                  }}
                >
                  {pack.versions.length ? (
                    pack.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                        {v.release ? "" : " · тестовая"}
                      </option>
                    ))
                  ) : (
                    <option>Нет совместимых версий</option>
                  )}
                </select>
              </label>
              <button
                className="button secondary"
                disabled={blocked || !version}
                onClick={compare}
              >
                <RefreshCw size={15} />
                Сравнить состав
              </button>
            </div>
            <p className="field-note">
              Показываем версии для текущего Minecraft и типа загрузчика. Миры,
              настройки и отдельно добавленные моды сохраняются.
            </p>
          </>
        )}
        {plan && (
          <div className="sync-plan">
            <div className="sync-plan-header">
              <div>
                <span className="eyebrow">ПРЕДПРОСМОТР</span>
                <h3>{plan.version.name}</h3>
              </div>
              <span>Применение еще не началось</span>
            </div>
            <div className="sync-summary">
              <span className="sync-added">
                <strong>+{plan.counts.add}</strong>добавить
              </span>
              <span>
                <strong>{plan.counts.replace}</strong>заменить
              </span>
              <span className="sync-removed">
                <strong>−{plan.counts.remove}</strong>убрать
              </span>
              <span>
                <strong>{plan.preserved.length}</strong>личных сохранить
              </span>
            </div>
            {plan.loaderChange && (
              <div className="info-box">
                <Info size={17} />
                <span>
                  Версия {plan.loaderChange.loader} изменится:{" "}
                  {plan.loaderChange.from} → {plan.loaderChange.to}. Файлы
                  загрузчика подготовятся при следующем запуске Minecraft.
                </span>
              </div>
            )}
            {plan.changes.length ? (
              <div className="sync-change-list">
                {plan.changes.map((c, n) => (
                  <div
                    className={"sync-change " + (c.conflict ? "conflict" : "")}
                    key={c.filename + n}
                  >
                    <span className={"sync-change-icon " + c.type}>
                      {c.type === "add" ? (
                        <Plus size={16} />
                      ) : c.type === "remove" ? (
                        <Minus size={16} />
                      ) : (
                        <RefreshCw size={14} />
                      )}
                    </span>
                    <div>
                      <strong>{c.name}</strong>
                      <span>
                        {c.current?.version || "Новый мод"}
                        {c.next && (
                          <>
                            <ArrowRight size={10} />
                            {c.next}
                          </>
                        )}
                      </span>
                      <small>
                        {c.type === "remove" ? c.current.filename : c.filename}
                      </small>
                    </div>
                    <span className="sync-change-status">
                      {c.conflict
                        ? "Локально изменен"
                        : c.type === "add"
                          ? "Добавление"
                          : c.type === "remove"
                            ? "Удаление из сборки"
                            : "Замена"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="sync-no-changes">
                <Check size={18} />
                Моды уже соответствуют выбранной версии.
              </div>
            )}
            {plan.preserved.length > 0 && (
              <details className="sync-preserved">
                <summary>
                  Личные моды останутся в сборке · {plan.preserved.length}
                </summary>
                <ul>
                  {plan.preserved.map((m) => (
                    <li key={m.filename}>
                      {m.name}
                      <span>{m.filename}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {plan.counts.conflicts > 0 && (
              <label className="sync-confirm">
                <input
                  type="checkbox"
                  checked={replaceLocal}
                  onChange={(e) => setReplaceLocal(e.target.checked)}
                  disabled={blocked}
                />
                <span>
                  Заменить локально измененные моды версиями из модпака.
                  Предыдущие файлы сохранятся для отката.
                </span>
              </label>
            )}
            <div className="sync-apply-footer">
              <span>
                <ShieldCheck size={15} />С резервной копией и проверкой
                зависимостей
              </span>
              <button
                className="button primary"
                disabled={
                  blocked || (plan.counts.conflicts > 0 && !replaceLocal)
                }
                onClick={apply}
              >
                <RefreshCw size={16} />
                Применить синхронизацию
              </button>
            </div>
          </div>
        )}
        {applied && (
          <div className="sync-success" role="status">
            <Check size={20} />
            <div>
              <strong>Сборка синхронизирована</strong>
              <span>
                {applied.version.name} · добавлено {applied.counts.added},
                заменено {applied.counts.updated}, убрано{" "}
                {applied.counts.removed}
              </span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
