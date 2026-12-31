import { getBootstrap } from "./api.js";
import { initNavigation } from "./navigation.js";
import { initLocalization } from "./i18n.js";

function dismissLaunchSplash() {
  const splash = document.querySelector("#launch-splash");
  if (!splash || splash.dataset.dismissed === "true") return;
  splash.dataset.dismissed = "true";
  splash.classList.add("is-hiding");
  window.setTimeout(() => splash.remove(), 720);
}

async function startMiniApp() {
  const minimumSplashTime = new Promise((resolve) => window.setTimeout(resolve, 1050));
  const webApp = window.Telegram?.WebApp;
  webApp?.ready();
  webApp?.expand();

  try {
    const [bootstrap] = await Promise.all([getBootstrap(), minimumSplashTime]);
    initLocalization(bootstrap?.user?.language || localStorage.getItem("auto-helper-language") || "ru");
    const telegramUser = window.Telegram?.WebApp?.initDataUnsafe?.user;
    const displayName = [telegramUser?.first_name, telegramUser?.last_name].filter(Boolean).join(" ");
    const avatar = document.querySelector(".topbar .avatar");
    if (avatar) {
      avatar.textContent = displayName ? Array.from(displayName.trim())[0].toLocaleUpperCase() : "•";
      if (displayName) avatar.setAttribute("aria-label", displayName);
    }
    initNavigation({ bootstrap });
    dismissLaunchSplash();
  } catch (error) {
    await minimumSplashTime;
    console.error("Mini App bootstrap failed:", error);
    initLocalization(localStorage.getItem("auto-helper-language") || "ru");
    initNavigation({
      connectionError: error?.message || "Не удалось подключиться к тестовому серверу."
    });
    dismissLaunchSplash();
  }
}

startMiniApp();
