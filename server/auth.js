export function authFailure(reason) {
  const text =
    typeof reason === "string"
      ? reason
      : [reason?.ts, reason?.message].filter(Boolean).join(" ");
  let message, code;
  if (text.includes("error.gui.closed") || text.includes("access_denied")) {
    code = "AUTH_CANCELLED";
    message =
      "Вход отменен. Нажмите «Войти через Microsoft», чтобы попробовать снова.";
  } else if (
    text.includes("error.auth.xsts") ||
    text.includes("Xbox") ||
    text.includes("xboxLive")
  ) {
    code = "XBOX_ACCOUNT_REQUIRED";
    message =
      "Не удалось подключить профиль Xbox. Проверьте, что в аккаунте Microsoft создан игровой профиль Xbox и разрешена сетевая игра.";
  } else if (
    (text.includes("error.auth.minecraft.profile") &&
      reason?.response?.status === 404) ||
    /license|лицензия/i.test(text)
  ) {
    code = "MINECRAFT_LICENSE_REQUIRED";
    message =
      "В аккаунте не найдена Minecraft Java Edition. Выберите аккаунт с купленной игрой или используйте локальный профиль.";
  } else if (/network|fetch|ENOTFOUND|ECONN|ETIMEDOUT/i.test(text)) {
    code = "AUTH_NETWORK_ERROR";
    message =
      "Не удалось связаться с Microsoft. Проверьте подключение к интернету и повторите вход.";
  } else {
    code = "AUTH_FAILED";
    message =
      "Не удалось завершить вход Microsoft. Попробуйте снова и выберите аккаунт с Minecraft Java Edition.";
  }
  return Object.assign(new Error(message), { code });
}

// Keep one OAuth window open; rejection must always release the lock.
export function createLoginFlow(authenticate) {
  let pending = false;
  return async () => {
    if (pending)
      throw Object.assign(
        new Error(
          "Окно Microsoft уже открыто. Завершите вход или закройте его.",
        ),
        { code: "AUTH_IN_PROGRESS" },
      );
    pending = true;
    try {
      return await authenticate();
    } catch (reason) {
      throw authFailure(reason);
    } finally {
      pending = false;
    }
  };
}
