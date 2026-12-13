import React, { useState } from "react";
import {
  LogIn,
  UserRound,
  LogOut,
  ExternalLink,
  Info,
  AlertCircle,
  Loader2,
  CheckCircle2,
} from "lucide-react";

export default function AccountPanel({
  account,
  desktop,
  username,
  onLogin,
  onLogout,
  onLocalProfile,
}) {
  const [tab, setTab] = useState("microsoft");
  const [name, setName] = useState(username || "AuroraPlayer");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const run = async (action) => {
    setFailure(null);
    setPending(true);
    try {
      await action();
    } catch (error) {
      setFailure(error);
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <div className="modal-symbol">
        <UserRound size={26} />
      </div>
      <h2>Аккаунт и профиль</h2>
      <p className="modal-description">
        Выбери, как ты хочешь играть. Для локального профиля достаточно
        никнейма.
      </p>
      <div className="account-tabs" role="tablist" aria-label="Способ входа">
        <button
          role="tab"
          id="microsoft-tab"
          aria-selected={tab === "microsoft"}
          aria-controls="microsoft-panel"
          disabled={pending}
          onClick={() => {
            setTab("microsoft");
            setFailure(null);
          }}
        >
          <LogIn size={16} />
          Microsoft
        </button>
        <button
          role="tab"
          id="local-tab"
          aria-selected={tab === "local"}
          aria-controls="local-panel"
          disabled={pending}
          onClick={() => {
            setTab("local");
            setFailure(null);
          }}
        >
          <UserRound size={16} />
          Локальный профиль
        </button>
      </div>
      {tab === "microsoft" ? (
        <section
          role="tabpanel"
          id="microsoft-panel"
          aria-labelledby="microsoft-tab"
        >
          {account ? (
            <>
              <div className="connected-account">
                <CheckCircle2 size={21} />
                <div>
                  <strong>{account.name}</strong>
                  <span>Microsoft подключен</span>
                </div>
              </div>
              <button
                className="button secondary full"
                disabled={pending}
                onClick={() => run(onLogout)}
              >
                <LogOut size={17} />
                Выйти из аккаунта
              </button>
            </>
          ) : (
            <>
              <p className="account-description">
                Войди в Microsoft с купленной Minecraft Java Edition для игры на
                лицензионных серверах.
              </p>
              <button
                className="button primary full"
                disabled={pending || desktop !== true}
                onClick={() => run(onLogin)}
              >
                {pending ? (
                  <Loader2 size={17} className="spin" />
                ) : (
                  <LogIn size={17} />
                )}{" "}
                {pending
                  ? "Ожидаем вход в окне Microsoft…"
                  : "Войти через Microsoft"}
              </button>
              {pending && (
                <div className="info-box" role="status">
                  <Info size={17} />
                  <span>
                    Открыто отдельное окно Microsoft. Заверши вход в нем или
                    закрой окно, чтобы отменить.
                  </span>
                </div>
              )}
              {desktop === false && (
                <div className="info-box">
                  <Info size={17} />
                  <span>
                    Для входа Microsoft открой приложение AuroraLauncher из
                    Finder.
                  </span>
                </div>
              )}
              <a
                className="button secondary full"
                href="https://signup.live.com/"
                target="_blank"
                rel="noreferrer"
              >
                Создать аккаунт Microsoft <ExternalLink size={15} />
              </a>
              <p className="field-note">
                Регистрация откроется на сайте Microsoft. Затем вернись сюда и
                нажми «Войти через Microsoft».
              </p>
            </>
          )}
          <p className="account-session-note">
            После закрытия AuroraLauncher потребуется снова войти в Microsoft.
          </p>
        </section>
      ) : (
        <section role="tabpanel" id="local-panel" aria-labelledby="local-tab">
          <p className="account-description">
            Профиль для одиночной офлайн-игры. Никнейм сохранится после
            перезапуска приложения.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              run(() => onLocalProfile(name.trim()));
            }}
          >
            <label htmlFor="local-username">Никнейм Minecraft</label>
            <input
              id="local-username"
              name="username"
              autoComplete="off"
              required
              minLength={3}
              maxLength={16}
              pattern="[A-Za-z0-9_]{3,16}"
              title="От 3 до 16 латинских букв, цифр или знаков _"
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={pending}
            />
            <p className="field-note">
              3–16 латинских букв, цифр или знаков _.
            </p>
            <button className="button primary full" disabled={pending}>
              {pending ? (
                <Loader2 size={17} className="spin" />
              ) : (
                <UserRound size={17} />
              )}
              Использовать локальный профиль
            </button>
          </form>
        </section>
      )}
      {failure && (
        <div
          className={
            failure.code === "AUTH_CANCELLED"
              ? "info-box account-feedback"
              : "error-banner account-feedback"
          }
          role={failure.code === "AUTH_CANCELLED" ? "status" : "alert"}
        >
          <AlertCircle size={17} />
          <span>{failure.message}</span>
        </div>
      )}
    </>
  );
}
