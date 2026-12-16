// TubeSieve – small i18n helper shared by the popup and the content script.
// Strings live in _locales/<lang>/messages.json; Safari picks the language from the system.
(function () {
  "use strict";
  const api = typeof browser !== "undefined" ? browser : chrome;

  // Looks the key up in the user's language, then fills $1, $2… from subs ourselves
  // (so it does not depend on how each browser handles placeholders).
  function t(key, subs) {
    let m = "";
    // Some browsers blank $1 when no substitutions are passed, so always pass them.
    try { m = api.i18n.getMessage(key, subs ? subs.map(String) : undefined) || ""; } catch (e) { /* fall through */ }
    if (!m) return key;
    return m.replace(/\$(\d+)/g, (all, n) => (subs && subs[n - 1] != null) ? String(subs[n - 1]) : all);
  }

  // Fills static markup marked with data-i18n* attributes (used by popup.html).
  function apply(root) {
    const scope = root || document;
    // Tell WebKit the page language so it picks the right CJK/Hangul font (popup only; never the YouTube page).
    if (scope.querySelector && scope.querySelector("[data-i18n]") && api.i18n.getUILanguage) {
      document.documentElement.lang = api.i18n.getUILanguage();
    }
    scope.querySelectorAll("[data-i18n]").forEach(el => { el.textContent = t(el.dataset.i18n); });
    scope.querySelectorAll("[data-i18n-html]").forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
    scope.querySelectorAll("[data-i18n-placeholder]").forEach(el => { el.placeholder = t(el.dataset.i18nPlaceholder); });
    scope.querySelectorAll("[data-i18n-aria]").forEach(el => { el.setAttribute("aria-label", t(el.dataset.i18nAria)); });
    scope.querySelectorAll("[data-i18n-title]").forEach(el => { el.title = t(el.dataset.i18nTitle); });
  }

  window.SFi18n = { t: t, apply: apply };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => apply());
  else apply();
})();
