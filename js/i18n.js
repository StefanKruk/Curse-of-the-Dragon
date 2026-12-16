/* i18n.js - translations with EN fallback. DOM-free.
   Missing keys fall back to English automatically. */
(function () {
  "use strict";
  var RL = (window.RL = window.RL || {});

  RL.LANGS = ["en", "it", "fr", "de", "nl"];
  // language persistence goes through RL.Storage (js/storage.js)

  var D = (RL.I18N = {});

  // Tables live in js/lang/*.js (one pure-data file per language); each
  // registers its object here at load.
  RL.addLang = function (lang, table) {
    var t = D[lang] = D[lang] || {};
    for (var k in table) t[k] = table[k];
  };

  // ------------------------------------------------------------ runtime
  RL.lang = "en";
  try {
    var stored = RL.Storage.getRaw(RL.Storage.KEYS.lang, null);
    if (stored && RL.LANGS.indexOf(stored) !== -1) RL.lang = stored;
    else if (typeof navigator !== "undefined" && navigator.language) {
      var base = String(navigator.language).slice(0, 2).toLowerCase();
      if (RL.LANGS.indexOf(base) !== -1) RL.lang = base;
    }
  } catch (e) { /* no storage / no navigator */ }

  RL.t = function (key, params) {
    var table = D[RL.lang] || D.en;
    var s = table[key];
    if (s == null) s = D.en[key];
    if (s == null) return key;
    if (params) {
      s = s.replace(/\{(\w+)\}/g, function (m, p) {
        return params[p] != null ? params[p] : m;
      });
    }
    return s;
  };

  RL.setLang = function (lang) {
    if (RL.LANGS.indexOf(lang) === -1) return;
    RL.lang = lang;
    RL.Storage.setRaw(RL.Storage.KEYS.lang, lang);
  };

  RL.langName = function (lang) {
    return { en: "EN", it: "IT", fr: "FR", de: "DE", nl: "NL" }[lang] || lang.toUpperCase();
  };
})();