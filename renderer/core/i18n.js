import en from '../lang/en.js';
import pt from '../lang/pt.js';
import fr from '../lang/fr.js';

/**
 * Interface language. Spanish is the source language: `t('Texto en español')` returns the text
 * itself for Spanish and the matching entry of renderer/lang/<code>.js for the others, falling back
 * to Spanish for anything not translated yet. Placeholders look like `{name}`.
 */
export const LANGUAGES = [
  ['es', 'Español'],
  ['en', 'English'],
  ['pt', 'Português'],
  ['fr', 'Français'],
];

const dictionaries = { en, pt, fr };
let current = 'es';
try {
  const saved = localStorage.getItem('lang');
  if (saved && (saved === 'es' || saved in dictionaries)) current = saved;
} catch {
  // Storage unavailable: stay on the default language.
}
document.documentElement.lang = current;

export const getLanguage = () => current;

export function t(source, params) {
  const text = dictionaries[current]?.[source] ?? source;
  return params ? text.replace(/\{(\w+)\}/g, (_, key) => String(params[key] ?? '')) : text;
}

/** Locale tag for dates and numbers. */
export const locale = () => current;

/** Switches the language and reloads the window so every tab is rebuilt in it. */
export function setLanguage(code) {
  if (code === current) return;
  try {
    localStorage.setItem('lang', code);
  } catch {
    // The saved settings still carry the choice.
  }
  location.reload();
}

/** Translates the static markup: [data-i18n] text and every title="" attribute. */
export function translateStatic(root = document) {
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.textContent.trim());
  for (const node of root.querySelectorAll('[title]')) node.title = t(node.title);
  for (const node of root.querySelectorAll('[aria-label]')) node.setAttribute('aria-label', t(node.getAttribute('aria-label')));
}
