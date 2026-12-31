import { setLanguage } from "../api.js";
import { setAppLanguage } from "../i18n.js";

const themes = {
  graphite: { label: "Графит", colors: ["#0b1219", "#55d9e8"] },
  ocean: { label: "Океан", colors: ["#091923", "#4da8ff"] },
  forest: { label: "Лес", colors: ["#101b17", "#69d69a"] },
  violet: { label: "Фиолет", colors: ["#171222", "#b69aff"] }
};

export function applySavedAppearance() {
  const name = localStorage.getItem("auto-helper-theme") || "graphite";
  const theme = themes[name] || themes.graphite;
  const accent = localStorage.getItem("auto-helper-accent") || theme.colors[1];
  document.documentElement.dataset.theme = name;
  document.documentElement.style.setProperty("--bg", theme.colors[0]);
  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--accent-soft", `color-mix(in srgb, ${accent} 14%, transparent)`);
}

export function renderProfile(bootstrap = {}) {
  const savedLanguage = localStorage.getItem("auto-helper-language");
  const currentLanguage = ["kk", "ru", "en"].includes(bootstrap?.user?.language)
    ? bootstrap.user.language
    : (["kk", "ru", "en"].includes(savedLanguage) ? savedLanguage : "ru");
  return `
    <section class="profile-screen">
      <section class="profile-identity">
        <div class="profile-avatar">•</div>
        <div>
          <p class="eyebrow">ЛИЧНЫЙ КАБИНЕТ</p>
          <h2>Ваш профиль</h2>
          <p class="muted">Настройки приложения и внешний вид.</p>
        </div>
      </section>

      <section class="profile-panel">
        <div class="section-heading"><h2>Язык приложения</h2><span class="muted">3 языка</span></div>
        <div class="profile-language-list" role="group" aria-label="Выбор языка">
          <button type="button" class="profile-language${currentLanguage === "ru" ? " active" : ""}" data-language="ru"><span>🇷🇺</span><span><strong>Русский</strong><small>Текущий язык</small></span><b>✓</b></button>
          <button type="button" class="profile-language${currentLanguage === "kk" ? " active" : ""}" data-language="kk"><span>🇰🇿</span><span><strong>Қазақша</strong><small>Казахский</small></span><b></b></button>
          <button type="button" class="profile-language${currentLanguage === "en" ? " active" : ""}" data-language="en"><span>🇬🇧</span><span><strong>English</strong><small>Английский</small></span><b></b></button>
        </div>
        <p class="profile-note" data-language-status>Выбор языка сохраняется в профиле.</p>
      </section>

      <section class="profile-panel">
        <div class="section-heading"><h2>Оформление</h2><span class="muted">Готовые темы</span></div>
        <div class="theme-grid">
          <button type="button" class="theme-option active" data-theme-choice="graphite"><span class="theme-preview theme-graphite"><i></i><i></i><i></i></span><strong>Графит</strong><small>TECH · основной</small></button>
          <button type="button" class="theme-option" data-theme-choice="ocean"><span class="theme-preview theme-ocean"><i></i><i></i><i></i></span><strong>Океан</strong><small>Холодный синий</small></button>
          <button type="button" class="theme-option" data-theme-choice="forest"><span class="theme-preview theme-forest"><i></i><i></i><i></i></span><strong>Лес</strong><small>Спокойный зелёный</small></button>
          <button type="button" class="theme-option" data-theme-choice="violet"><span class="theme-preview theme-violet"><i></i><i></i><i></i></span><strong>Фиолет</strong><small>Глубокий оттенок</small></button>
        </div>
      </section>

      <section class="profile-panel">
        <div class="section-heading"><h2>Свой цвет акцента</h2><span class="muted">Тонкая настройка</span></div>
        <label class="profile-color-row" for="profile-accent">
          <span><strong>Цвет интерфейса</strong><small>Кнопки, выделения и значки</small></span>
          <input id="profile-accent" type="color" value="#55d9e8" aria-label="Выбрать цвет акцента">
        </label>
        <button class="profile-reset" type="button" data-profile-reset>Сбросить оформление</button>
      </section>

      <p class="profile-footer">Автомобильный помощник · TECH</p>
    </section>
  `;
}

export function initProfileSettings(root, bootstrap = {}) {
  const firstName = window.Telegram?.WebApp?.initDataUnsafe?.user?.first_name || "";
  const avatar = root.querySelector(".profile-avatar");
  if (avatar) avatar.textContent = firstName.trim() ? Array.from(firstName.trim())[0].toLocaleUpperCase() : "•";
  const savedTheme = localStorage.getItem("auto-helper-theme") || "graphite";
  const savedAccent = localStorage.getItem("auto-helper-accent");
  const localLanguage = localStorage.getItem("auto-helper-language");
  const savedLanguage = ["kk", "ru", "en"].includes(bootstrap?.user?.language)
    ? bootstrap.user.language
    : (["kk", "ru", "en"].includes(localLanguage) ? localLanguage : "ru");

  function applyTheme(themeName, accent = null) {
    const theme = themes[themeName] || themes.graphite;
    const selectedAccent = accent || theme.colors[1];
    document.documentElement.dataset.theme = themeName;
    document.documentElement.style.setProperty("--bg", theme.colors[0]);
    document.documentElement.style.setProperty("--accent", selectedAccent);
    document.documentElement.style.setProperty("--accent-soft", `color-mix(in srgb, ${selectedAccent} 14%, transparent)`);
    root.querySelectorAll("[data-theme-choice]").forEach((button) => {
      button.classList.toggle("active", button.dataset.themeChoice === themeName);
    });
  }

  applyTheme(savedTheme, savedAccent);
  const colorInput = root.querySelector("#profile-accent");
  if (savedAccent && colorInput) colorInput.value = savedAccent;
  root.querySelectorAll("[data-language]").forEach((button) => {
    const selected = button.dataset.language === savedLanguage;
    button.classList.toggle("active", selected);
    button.querySelector("b").textContent = selected ? "✓" : "";
  });

  if (root.dataset.profileSettingsBound === "true") return;
  root.dataset.profileSettingsBound = "true";

  root.addEventListener("click", (event) => {
    const themeButton = event.target.closest("[data-theme-choice]");
    if (themeButton) {
      const themeName = themeButton.dataset.themeChoice;
      localStorage.setItem("auto-helper-theme", themeName);
      localStorage.removeItem("auto-helper-accent");
      const input = root.querySelector("#profile-accent");
      if (input) input.value = themes[themeName].colors[1];
      applyTheme(themeName);
      return;
    }

    const languageButton = event.target.closest("[data-language]");
    if (languageButton) {
      const language = languageButton.dataset.language;
      const status = root.querySelector("[data-language-status]");
      if (status) status.textContent = "Сохраняем язык…";
      root.querySelectorAll("[data-language]").forEach((button) => {
        const selected = button.dataset.language === language;
        button.classList.toggle("active", selected);
        button.querySelector("b").textContent = selected ? "✓" : "";
      });
      setLanguage(language).then(() => {
        localStorage.setItem("auto-helper-language", language);
        setAppLanguage(language);
        if (status) status.textContent = "Язык сохранён.";
      }).catch((error) => {
        root.querySelectorAll("[data-language]").forEach((button) => {
          const selected = button.dataset.language === savedLanguage;
          button.classList.toggle("active", selected);
          button.querySelector("b").textContent = selected ? "✓" : "";
        });
        if (status) status.textContent = error?.message || "Не удалось сохранить язык.";
      });
      return;
    }

    if (event.target.closest("[data-profile-reset]")) {
      localStorage.removeItem("auto-helper-theme");
      localStorage.removeItem("auto-helper-accent");
      localStorage.setItem("auto-helper-language", "ru");
      setAppLanguage("ru");
      const input = root.querySelector("#profile-accent");
      if (input) input.value = themes.graphite.colors[1];
      applyTheme("graphite");
      root.querySelectorAll("[data-language]").forEach((button) => {
        const selected = button.dataset.language === "ru";
        button.classList.toggle("active", selected);
        button.querySelector("b").textContent = selected ? "✓" : "";
      });
      setLanguage("ru").catch(() => {});
    }
  });

  root.addEventListener("input", (event) => {
    if (event.target.id !== "profile-accent") return;
    const accent = event.target.value;
    localStorage.setItem("auto-helper-accent", accent);
    applyTheme(document.documentElement.dataset.theme || "graphite", accent);
  });
}
