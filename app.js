const MESSAGE_URL = "./data/messages.json?v=11";
const STORAGE_KEY = "365reasons.pwa.projectStartDate";
const PROJECT_START_DATE = "2026-12-09";
const SCREEN_IDS = ["welcome-screen", "daily-screen", "archive-screen", "detail-screen", "settings-screen"];

let messages = [];
let projectStartDate;
let selectedMessageId = null;
let appReady = false;
let messageLoadFailed = false;

const $ = (selector) => document.querySelector(selector);
const screenFor = (name) => document.getElementById(name + "-screen");

window.addEventListener("error", (event) => {
  console.error("[365 Reasons] JavaScript грешка:", event.message, event.filename, event.lineno);
});
window.addEventListener("unhandledrejection", (event) => {
  console.error("[365 Reasons] Необработена асинхронна грешка:", event.reason);
});

function inspectPageResources() {
  const stylesheetLink = document.querySelector('link[rel="stylesheet"]');
  const stylesheetLoaded = Boolean(stylesheetLink && stylesheetLink.sheet);
  const requiredIds = ["welcome-screen", "welcome-title", "daily-screen", "daily-card", "archive-screen", "archive-list", "error-banner"];
  const missingIds = requiredIds.filter((id) => !document.getElementById(id));
  console.info("[365 Reasons] Ресурси и HTML", {
    pageUrl: location.href,
    stylesheetUrl: stylesheetLink ? stylesheetLink.href : null,
    stylesheetLoaded,
    missingIds
  });
  if (!stylesheetLoaded) console.error("[365 Reasons] CSS файлът не е зареден. Провери заявката към styles.css.");
  if (missingIds.length) throw new Error("Липсват HTML елементи: " + missingIds.join(", "));
  return stylesheetLoaded;
}

async function runLocalServiceWorkerDiagnostic() {
  const isLocalhost = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if (!isLocalhost) return true;

  const cleanupKey = "365reasons.localWorkerCleanupComplete";
  const reloadKey = "365reasons.localWorkerReloadCount";
  console.info("[365 Reasons] Диагностика без Service Worker за localhost.");
  try {
    if (!sessionStorage.getItem(cleanupKey)) {
      if ("serviceWorker" in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        const sameOrigin = registrations.filter((registration) => {
          try { return new URL(registration.scope).origin === location.origin; }
          catch { return false; }
        });
        const results = await Promise.all(sameOrigin.map((registration) => registration.unregister()));
        console.info("[365 Reasons] Отписани регистрации за текущия localhost origin:", sameOrigin.length, results);
      }

      if ("caches" in window) {
        const allNames = await caches.keys();
        const targetNames = allNames.filter((name) => name.startsWith("365-reasons"));
        const results = await Promise.all(targetNames.map((name) => caches.delete(name)));
        console.info("[365 Reasons] Изтрити кешове 365-reasons*:", targetNames, results);
        console.info("[365 Reasons] Останалите кешове не са променяни:", allNames.filter((name) => !name.startsWith("365-reasons")));
      }
      sessionStorage.setItem(cleanupKey, "1");
    }

    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      const attempts = Number(sessionStorage.getItem(reloadKey) || "0");
      if (attempts < 1) {
        sessionStorage.setItem(reloadKey, String(attempts + 1));
        console.info("[365 Reasons] Презареждам веднъж, за да отпадне контролерът от текущия таб.");
        location.reload();
        return false;
      }
      console.warn("[365 Reasons] Safari все още показва стар контролер; регистрацията е отписана и кешът е изчистен.");
    } else {
      sessionStorage.removeItem(reloadKey);
    }
  } catch (error) {
    console.warn("[365 Reasons] Диагностичното почистване не успя; приложението продължава.", error);
  }
  return true;
}

function localDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return year + "-" + month + "-" + day;
}

function parseLocalDate(value) {
  const parts = value.split("-").map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2], 12);
}

function getProjectStartDate() {
  // Keep the project calendar fixed and overwrite any earlier per-device start date.
  localStorage.setItem(STORAGE_KEY, PROJECT_START_DATE);
  return parseLocalDate(PROJECT_START_DATE);
}

function dayNumberFor(date) {
  const start = projectStartDate;
  const startUtc = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const dateUtc = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.max(1, Math.floor((dateUtc - startUtc) / 86400000) + 1);
}

function dateForMessage(id) {
  const result = new Date(projectStartDate);
  result.setDate(result.getDate() + id - 1);
  return result;
}

function formatDate(date, options) {
  return new Intl.DateTimeFormat("bg-BG", options).format(date);
}

function showError(message) {
  const banner = $("#error-banner");
  banner.textContent = message;
  banner.hidden = false;
}

function hideError() {
  $("#error-banner").hidden = true;
}

function setScreen(name) {
  if (name === "daily" && !appReady) {
    console.warn("[365 Reasons] Днешното послание не е отворено: данните още не са готови.");
    showError(messageLoadFailed
      ? "Посланията не се заредиха. Провери връзката и презареди приложението."
      : "Посланията още се зареждат. Опитай отново след малко.");
    return;
  }
  SCREEN_IDS.forEach((id) => { document.getElementById(id).hidden = true; });
  const target = screenFor(name);
  if (target) target.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
  hideError();
  if (name === "daily") renderToday();
  if (name === "archive") renderArchive();
  if (name === "settings") renderSettings();
  if (name === "detail") renderDetail();
}

function renderToday() {
  const container = $("#daily-card");
  console.info("[365 Reasons] renderToday: начало", { messageCount: messages.length, hasProjectStartDate: Boolean(projectStartDate), hasCardElement: Boolean(container) });
  if (!container) {
    console.error("[365 Reasons] Липсва HTML елементът #daily-card.");
    showError("Не успях да намеря картата за днешното послание. Презареди приложението.");
    return;
  }
  try {
    if (!appReady || !projectStartDate || messages.length !== 365) {
      throw new Error("Данните за посланията все още не са готови.");
    }
    const today = new Date();
    const number = dayNumberFor(today);
    console.info("[365 Reasons] renderToday: изчислен номер", number);
    if (number > 365) {
      container.innerHTML = '<p class="card-meta">365 ДНИ</p><h2>Годината с теб</h2><p class="message-body">Всичките 365 послания вече са прочетени.</p><p class="signature">С обич, Невина</p>';
      return;
    }
    if (!Number.isInteger(number) || number < 1 || number > 365) {
      throw new Error("Изчисленият номер на посланието е невалиден: " + number);
    }
    const message = messages.find((item) => item.id === number);
    console.info("[365 Reasons] renderToday: намерен запис", message ? { id: message.id, title: message.title, messageLength: message.message.length } : null);
    if (!message) throw new Error("Не е намерено послание с номер " + number + ".");
    container.innerHTML = renderMessageCard(message, number, today);
    console.info("[365 Reasons] renderToday: карта визуализирана", { htmlLength: container.innerHTML.length });
  } catch (error) {
    console.error("[365 Reasons] Грешка при визуализиране на днешното послание:", error);
    container.innerHTML = '<h2>Посланието не може да се покаже</h2><p class="message-body">' + escapeHtml(error.message) + ' Презареди приложението и опитай отново.</p>';
    showError("Възникна проблем при зареждането на днешното послание. Презареди приложението и опитай отново.");
  }
}

function renderMessageCard(message, dayNumber, date) {
  return '<div class="card-meta"><span>ДНЕШНОТО ПИСМО</span><span>ДЕН ' + dayNumber + ' / 365</span></div>' +
    '<p class="card-date">' + escapeHtml(formatDate(date, { weekday: "long", day: "numeric", month: "long" })) + '</p>' +
    '<div class="card-rule"></div>' +
    '<h2>' + escapeHtml(message.title) + '</h2>' +
    '<p class="message-body">' + escapeHtml(message.message) + '</p>' +
    '<div class="signature-rule"></div>' +
    '<p class="signature">' + escapeHtml(message.signature) + '</p>';
}

function renderArchive() {
  const unlocked = Math.min(dayNumberFor(new Date()), messages.length);
  $("#archive-count").textContent = unlocked + " / " + messages.length + " ОТКЛЮЧЕНИ";
  const list = $("#archive-list");
  if (!unlocked) {
    list.innerHTML = '<div class="archive-empty glass">Първото послание ще се появи днес.</div>';
    return;
  }
  const entries = messages.slice(0, unlocked).reverse();
  list.innerHTML = entries.map((message) => {
    const date = dateForMessage(message.id);
    return '<button class="archive-entry glass" data-message-id="' + message.id + '" aria-label="Отвори послание ' + message.id + '">' +
      '<div class="archive-entry-top"><span>ПОСЛАНИЕ №' + String(message.id).padStart(3, "0") + '</span><span>ОТКЛЮЧЕНО</span></div>' +
      '<h2>' + escapeHtml(message.title) + '</h2>' +
      '<time datetime="' + localDateString(date) + '">' + escapeHtml(formatDate(date, { day: "numeric", month: "long", year: "numeric" })) + '</time>' +
      '</button>';
  }).join("");
}

function renderDetail() {
  const unlocked = Math.min(dayNumberFor(new Date()), messages.length);
  const message = messages.find((item) => item.id === selectedMessageId);
  if (!message || message.id > unlocked) {
    setScreen("archive");
    return;
  }
  $("#detail-heading").textContent = "Послание №" + message.id;
  $("#detail-card").innerHTML = '<div class="card-meta"><span>АРХИВ</span><span>ДЕН ' + message.id + ' / ' + unlocked + '</span></div>' +
    '<p class="card-date">' + escapeHtml(formatDate(dateForMessage(message.id), { weekday: "long", day: "numeric", month: "long", year: "numeric" })) + '</p>' +
    '<div class="card-rule"></div><h2>' + escapeHtml(message.title) + '</h2>' +
    '<p class="message-body">' + escapeHtml(message.message) + '</p><div class="signature-rule"></div>' +
    '<p class="signature">' + escapeHtml(message.signature) + '</p>';
  const older = $("#detail-screen [data-action=older]");
  const newer = $("#detail-screen [data-action=newer]");
  older.disabled = message.id <= 1;
  newer.disabled = message.id >= unlocked;
}

function renderSettings() {
  $("#start-date-label").textContent = formatDate(projectStartDate, { day: "numeric", month: "long", year: "numeric" });
}

function openNeighbor(offset) {
  const unlocked = Math.min(dayNumberFor(new Date()), messages.length);
  const nextId = selectedMessageId + offset;
  if (nextId < 1 || nextId > unlocked) return;
  selectedMessageId = nextId;
  renderDetail();
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

document.addEventListener("click", (event) => {
  const archiveEntry = event.target.closest("[data-message-id]");
  if (archiveEntry) {
    selectedMessageId = Number(archiveEntry.dataset.messageId);
    setScreen("detail");
    return;
  }

  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;
  console.info("[365 Reasons] Натиснато действие:", actionButton.dataset.action);
  switch (actionButton.dataset.action) {
    case "home": setScreen("welcome"); break;
    case "today": setScreen("daily"); break;
    case "archive": setScreen("archive"); break;
    case "settings": setScreen("settings"); break;
    case "older": openNeighbor(-1); break;
    case "newer": openNeighbor(1); break;
  }
});

async function startApp() {
  try {
    const canContinue = await runLocalServiceWorkerDiagnostic();
    if (!canContinue) return;
    console.info("[365 Reasons] Зареждам от актуалните файлове на локалния сървър.");
    console.info("[365 Reasons] Зареждам посланията от", new URL(MESSAGE_URL, document.baseURI).href);
    const stylesheetLoaded = inspectPageResources();
    const response = await fetch(MESSAGE_URL, { cache: "no-store" });
    console.info("[365 Reasons] Отговор от messages.json", { status: response.status, ok: response.ok });
    if (!response.ok) throw new Error("messages.json не може да бъде зареден.");
    messages = await response.json();
    validateMessages(messages);
    console.info("[365 Reasons] messages.json е валиден", { count: messages.length, firstId: messages[0].id, lastId: Math.max(...messages.map((item) => item.id)) });
    projectStartDate = getProjectStartDate();
    appReady = true;
    setScreen("welcome");
    if (!stylesheetLoaded) showError("Дизайнът не се зареди. Провери, че styles.css е достъпен, и презареди приложението.");
  } catch (error) {
    messageLoadFailed = true;
    showError("Не успях да заредя посланията. Провери връзката и презареди приложението.");
    console.error("[365 Reasons] Неуспешно стартиране:", error);
  }
}

function validateMessages(items) {
  if (!Array.isArray(items) || items.length !== 365) throw new Error("Очакват се точно 365 послания.");
  const ids = new Set();
  for (const item of items) {
    if (!Number.isInteger(item.id) || item.id < 1 || item.id > 365 || ids.has(item.id)) throw new Error("Номерацията на посланията е невалидна.");
    if (!item.title || !item.message || item.signature !== "С обич, Невина") throw new Error("Послание с липсващо съдържание.");
    ids.add(item.id);
  }
  if (ids.size !== 365) throw new Error("Има пропуснати номера на послания.");
}

window.addEventListener("pageshow", () => {
  if (projectStartDate && !$("#daily-screen").hidden) renderToday();
});
startApp();
