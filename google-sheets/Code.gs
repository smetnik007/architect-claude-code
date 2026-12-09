/**
 * ============================================================
 *  Приём заявок с лендинга «Архитектор на Claude Code»
 *  Google Таблица + Google Apps Script
 * ============================================================
 *
 *  Что делает скрипт:
 *   1. Принимает POST от формы (form-urlencoded или JSON).
 *   2. Проверяет данные, отсекает ботов по honeypot-полю.
 *   3. Защищает от дублей и одновременных записей.
 *   4. Добавляет строку в лист Google Таблицы.
 *   5. Опционально отправляет уведомление в Telegram.
 *
 *  Куда класть: Google Таблица → Расширения → Apps Script.
 *  Настройка: см. FORM-SETUP.md в корне проекта.
 *
 *  ВАЖНО: токены и ID таблицы хранятся только здесь, в
 *  Script Properties. В клиентском коде сайта их быть не должно.
 */

var DEFAULT_SHEET_NAME = "Заявки";
var DEFAULT_TIMEZONE = "Europe/Moscow";
var SCRIPT_VERSION = "1.0.1";

var HEADERS = [
  "Дата",
  "Имя",
  "Контакт",
  "Задача",
  "Страница",
  "UTM",
  "Referrer",
  "Версия согласия",
  "Согласие",
  "Источник",
];

var LIMITS = {
  name: 80,
  contact: 120,
  goal: 1000,
  page: 500,
  referrer: 500,
  utm: 500,
  consentVersion: 32,
  source: 60,
};

/* ---------- Точки входа ---------- */

/**
 * Проверка работоспособности.
 * Откройте URL веб-приложения в браузере — должен вернуться JSON
 * { ok: true, service: "siteclaude-leads" }.
 */
function doGet() {
  return jsonOutput_({
    ok: true,
    service: "siteclaude-leads",
    version: SCRIPT_VERSION,
    time: new Date().toISOString(),
  });
}

/**
 * Приём заявки.
 */
function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;

  try {
    locked = lock.tryLock(10000);
    if (!locked) {
      return jsonOutput_({ ok: false, error: "busy" });
    }

    var props = PropertiesService.getScriptProperties();
    var data = parsePayload_(e);

    // Honeypot: скрытое поле должны заполнять только боты.
    if (data.company) {
      console.warn("Lead skipped: honeypot triggered.");
      return jsonOutput_({ ok: true, skipped: "honeypot" });
    }

    var validation = validate_(data);
    if (!validation.ok) {
      return jsonOutput_({ ok: false, error: validation.error });
    }

    // Защита от двойного клика и повторной отправки.
    var cache = CacheService.getScriptCache();
    var cacheKey = "lead_" + contactHash_(data.contact).slice(0, 80);
    if (cache.get(cacheKey)) {
      return jsonOutput_({ ok: true, duplicate: true });
    }

    var spreadsheet = getSpreadsheet_(props);
    var sheet = getSheet_(spreadsheet, props.getProperty("SHEET_NAME"));
    ensureHeaders_(sheet);

    var timezone = props.getProperty("TIMEZONE") || DEFAULT_TIMEZONE;
    var timestamp = Utilities.formatDate(new Date(), timezone, "dd.MM.yyyy HH:mm:ss");

    sheet.appendRow([
      sanitizeCell_(timestamp),
      sanitizeCell_(data.name),
      sanitizeCell_(data.contact),
      sanitizeCell_(data.goal),
      sanitizeCell_(data.page),
      sanitizeCell_(data.utm),
      sanitizeCell_(data.referrer),
      sanitizeCell_(data.consent_version),
      "Да",
      sanitizeCell_(data.source || "site"),
    ]);

    cache.put(cacheKey, "1", 180);

    notifyTelegram_(props, data, timestamp);

    return jsonOutput_({ ok: true });
  } catch (error) {
    console.error("Lead was not saved: " + (error && error.stack ? error.stack : error));
    return jsonOutput_({ ok: false, error: "internal" });
  } finally {
    if (locked) {
      try {
        lock.releaseLock();
      } catch (releaseError) {
        console.warn("Lock release failed: " + releaseError);
      }
    }
  }
}

/* ---------- Разбор входящих данных ---------- */

function parsePayload_(e) {
  var params = {};

  // Apps Script сам разбирает application/x-www-form-urlencoded в e.parameter.
  if (e && e.parameter) {
    Object.keys(e.parameter).forEach(function (key) {
      params[key] = e.parameter[key];
    });
  }

  var raw = e && e.postData && e.postData.contents;
  if (raw) {
    var type = String((e.postData && e.postData.type) || "").toLowerCase();
    var trimmed = String(raw).trim();

    if (type.indexOf("application/json") !== -1 || trimmed.charAt(0) === "{") {
      try {
        var parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          Object.keys(parsed).forEach(function (key) {
            if (params[key] === undefined) params[key] = parsed[key];
          });
        }
      } catch (jsonError) {
        console.warn("Invalid JSON payload: " + jsonError);
      }
    } else if (type.indexOf("application/x-www-form-urlencoded") !== -1 && !e.parameter) {
      trimmed.split("&").forEach(function (pair) {
        if (!pair) return;
        var index = pair.indexOf("=");
        var key = index === -1 ? pair : pair.slice(0, index);
        var value = index === -1 ? "" : pair.slice(index + 1);
        params[decodeURIComponent(key.replace(/\+/g, " "))] = decodeURIComponent(
          value.replace(/\+/g, " ")
        );
      });
    }
  }

  return {
    name: clean_(params.name, LIMITS.name),
    contact: clean_(params.contact, LIMITS.contact),
    goal: clean_(params.goal, LIMITS.goal),
    company: clean_(params.company, 200),
    page: clean_(params.page, LIMITS.page),
    referrer: clean_(params.referrer, LIMITS.referrer),
    utm: clean_(params.utm, LIMITS.utm),
    consent: clean_(params.consent, 16).toLowerCase(),
    consent_version: clean_(params.consent_version, LIMITS.consentVersion),
    source: clean_(params.source, LIMITS.source),
  };
}

function validate_(data) {
  if (data.name.length < 2) return { ok: false, error: "name" };
  if (data.contact.length < 3) return { ok: false, error: "contact" };

  var consentOk = ["1", "true", "yes", "on", "да"].indexOf(data.consent) !== -1;
  if (!consentOk) return { ok: false, error: "consent" };

  if (!data.consent_version) return { ok: false, error: "consent_version" };

  return { ok: true };
}

function clean_(value, maxLength) {
  if (value === undefined || value === null) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, maxLength);
}

/* ---------- Google Таблица ---------- */

function getSpreadsheet_(props) {
  var sheetId = (props.getProperty("SHEET_ID") || "").trim();

  if (sheetId) {
    return SpreadsheetApp.openById(sheetId);
  }

  // Запасной вариант — если скрипт привязан к таблице.
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;

  throw new Error("SHEET_ID не задан в Script Properties.");
}

function getSheet_(spreadsheet, sheetName) {
  var name = (sheetName || "").trim() || DEFAULT_SHEET_NAME;
  return spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
}

function ensureHeaders_(sheet) {
  var existing = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
  var isEmpty = existing.every(function (value) {
    return value === "" || value === null;
  });

  if (!isEmpty) return;

  var range = sheet.getRange(1, 1, 1, HEADERS.length);
  range.setValues([HEADERS]);
  range.setFontWeight("bold");
  range.setBackground("#FFF0E6");
  range.setFontColor("#171310");
  sheet.setFrozenRows(1);
}

/**
 * Безопасная запись в ячейку: не даём Excel/Google Sheets
 * воспринять пользовательский текст как формулу.
 */
function sanitizeCell_(value) {
  var text = value === undefined || value === null ? "" : String(value);
  if (/^[=+\-@]/.test(text)) return "'" + text;
  return text;
}

function contactHash_(contact) {
  var normalized = String(contact).toLowerCase().replace(/\s+/g, "");
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, normalized);
  return digest
    .map(function (byte) {
      return ("0" + (byte & 0xff).toString(16)).slice(-2);
    })
    .join("");
}

/* ---------- Telegram (опционально) ---------- */

function notifyTelegram_(props, data, timestamp) {
  var token = (props.getProperty("TG_TOKEN") || "").trim();
  var chatId = (props.getProperty("TG_CHAT_ID") || "").trim();
  if (!token || !chatId) return;

  var includePii = String(props.getProperty("TG_INCLUDE_PII") || "").toLowerCase() === "true";

  var lines = [
    "Новая заявка на курс",
    "Время: " + escapeHtml_(timestamp),
  ];

  if (includePii) {
    lines.push("Имя: " + escapeHtml_(data.name));
    lines.push("Контакт: " + escapeHtml_(data.contact));
    if (data.goal) lines.push("Задача: " + escapeHtml_(data.goal));
  } else {
    lines.push("Персональные данные скрыты (TG_INCLUDE_PII=false).");
    lines.push("Смотрите строку в Google Таблице.");
  }

  if (data.utm) lines.push("UTM: " + escapeHtml_(data.utm));

  try {
    var response = UrlFetchApp.fetch(
      "https://api.telegram.org/bot" + token + "/sendMessage",
      {
        method: "post",
        payload: {
          chat_id: chatId,
          text: lines.join("\n"),
          parse_mode: "HTML",
          disable_web_page_preview: true,
        },
        muteHttpExceptions: true,
      }
    );

    if (response.getResponseCode() >= 300) {
      console.warn("Telegram notification failed: " + response.getContentText());
    }
  } catch (error) {
    // Уведомление не должно ломать сохранение заявки.
    console.warn("Telegram notification error: " + error);
  }
}

function escapeHtml_(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ---------- Служебное ---------- */

function jsonOutput_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Запустите один раз вручную после заполнения Script Properties:
 * создаст лист, шапку и проверит доступ к таблице.
 */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var spreadsheet = getSpreadsheet_(props);
  var sheet = getSheet_(spreadsheet, props.getProperty("SHEET_NAME"));

  ensureHeaders_(sheet);
  sheet.setColumnWidth(1, 150);
  sheet.setColumnWidth(2, 160);
  sheet.setColumnWidth(3, 200);
  sheet.setColumnWidth(4, 320);
  sheet.setColumnWidth(5, 260);

  Logger.log("Готово. Таблица: " + spreadsheet.getUrl());
  Logger.log("Лист: " + sheet.getName());
}

/**
 * Тест уведомления в Telegram (необязательно).
 */
function testTelegram() {
  var props = PropertiesService.getScriptProperties();
  notifyTelegram_(
    props,
    {
      name: "Тест",
      contact: "@test",
      goal: "Проверка уведомлений",
      utm: "",
    },
    Utilities.formatDate(
      new Date(),
      props.getProperty("TIMEZONE") || DEFAULT_TIMEZONE,
      "dd.MM.yyyy HH:mm:ss"
    )
  );
}
