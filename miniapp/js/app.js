import { getBootstrap } from "./api.js";
import { initNavigation } from "./navigation.js";
import { initLocalization } from "./i18n.js";

async function startMiniApp() {
  const webApp = window.Telegram?.WebApp;
  webApp?.ready();
  webApp?.expand();

  try {
    const bootstrap = await getBootstrap();
    initLocalization(localStorage.getItem("auto-helper-language") || bootstrap?.user?.language || "ru");
    const telegramUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
    const displayName = [telegramUser?.first_name, telegramUser?.last_name].filter(Boolean).join(" ");
    const avatar = document.querySelector(".topbar .avatar");
    if (avatar) {
      avatar.textContent = displayName ? Array.from(displayName.trim())[0].toLocaleUpperCase() : "•";
      if (displayName) avatar.setAttribute("aria-label", displayName);
    }
    initNavigation({ bootstrap });
  } catch (error) {
    console.error("Mini App bootstrap failed:", error);
    initLocalization(localStorage.getItem("auto-helper-language") || "ru");
    initNavigation({
      connectionError: error?.message || "Не удалось подключиться к тестовому серверу."
    });
  }
}

startMiniApp();
