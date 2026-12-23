/**
 * Loads the interface texts. Every visible string comes from `locales/<lang>.json`,
 * nothing is written into HTML or JS.
 */

const DEFAULT_LANGUAGE = 'de';

let messages = {};
let currentLanguage = DEFAULT_LANGUAGE;

/** Loads a locale file; the language switch is not exposed yet. */
export async function loadMessages(language = DEFAULT_LANGUAGE) {
  const response = await fetch(`./locales/${language}.json`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Cannot load locale "${language}" (${response.status})`);
  messages = await response.json();
  currentLanguage = language;
  document.documentElement.lang = language;
  return messages;
}

export function getLanguage() {
  return currentLanguage;
}

function lookup(key) {
  return key.split('.').reduce((node, part) => (
    node && typeof node === 'object' ? node[part] : undefined
  ), messages);
}

/**
 * Returns the text for a dotted key, with `{name}` placeholders replaced.
 * An unknown key returns the key itself, so a gap is visible instead of empty.
 */
export function t(key, params = {}) {
  const value = lookup(key);
  if (typeof value !== 'string') {
    if (value === undefined) console.warn(`[i18n] missing key: ${key}`);
    return key;
  }
  return value.replace(/\{(\w+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  ));
}

export function hasKey(key) {
  return typeof lookup(key) === 'string';
}

const ATTRIBUTE_BINDINGS = [
  ['data-i18n-placeholder', 'placeholder'],
  ['data-i18n-title', 'title'],
  ['data-i18n-aria-label', 'aria-label'],
  ['data-i18n-content', 'content'],
];

/** Fills every `data-i18n*` element inside `root` with its text. */
export function applyTranslations(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((element) => {
    element.textContent = t(element.getAttribute('data-i18n'));
  });

  ATTRIBUTE_BINDINGS.forEach(([dataAttribute, targetAttribute]) => {
    root.querySelectorAll(`[${dataAttribute}]`).forEach((element) => {
      element.setAttribute(targetAttribute, t(element.getAttribute(dataAttribute)));
    });
  });
}
