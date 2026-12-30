import { getBootstrap } from "./api.js";
import { initNavigation } from "./navigation.js";

async function startMiniApp() {
  const webApp = window.Telegram?.WebApp;
  webApp?.ready();
  webApp?.expand();

  try {
    const bootstrap = await getBootstrap();
    initNavigation({ bootstrap });
  } catch (error) {
    console.error("Mini App bootstrap failed:", error);
    initNavigation({
      connectionError: error?.message || "Не удалось подключиться к тестовому серверу."
    });
  }
}

startMiniApp();
