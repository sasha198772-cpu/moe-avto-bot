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
  const minimumSplashTime = new Promise((resolve) => window.setTimeout(resolve, 3200));
  const webApp = window.Telegram?.WebApp;
  webApp?.ready();
  webApp?.expand();

  try {
    const [bootstrap] = await Promise.all([getBootstrap(), minimumSplashTime]);
    initLocalization(bootstrap?.user?.language || localStorage.getItem("auto-helper-language") || "ru");
    const communityCount = document.querySelector("#community-count");
    if (communityCount) {
      const total = Number(bootstrap?.communityCount);
      communityCount.textContent = Number.isSafeInteger(total) && total >= 0
        ? total.toLocaleString("ru-RU")
        : "—";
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
