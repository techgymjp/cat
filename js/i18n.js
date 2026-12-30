// 15言語の切り替え。文言は js/lang/<言語>.js にある。
// 決め方：URL の ?lang=xx ＞ 前回選んだ言語 ＞ 端末（ブラウザ）の言語。15言語以外は英語
import ja from './lang/ja.js';
import en from './lang/en.js';
import ko from './lang/ko.js';
import zhTW from './lang/zh-TW.js';
import es from './lang/es.js';
import fr from './lang/fr.js';
import de from './lang/de.js';
import it from './lang/it.js';
import pt from './lang/pt.js';
import id from './lang/id.js';
import vi from './lang/vi.js';
import th from './lang/th.js';
import tr from './lang/tr.js';
import ru from './lang/ru.js';
import ar from './lang/ar.js';

const DICT = { ja, en, ko, 'zh-TW': zhTW, es, fr, de, it, pt, id, vi, th, tr, ru, ar };

// 言語の選択肢（その言語での名前）。並びは選択メニューの順
export const LANGS = [
  ['ja', '日本語'], ['en', 'English'], ['ko', '한국어'], ['zh-TW', '繁體中文'], ['es', 'Español'],
  ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['id', 'Bahasa Indonesia'],
  ['vi', 'Tiếng Việt'], ['th', 'ไทย'], ['tr', 'Türkçe'], ['ru', 'Русский'], ['ar', 'العربية'],
];
const RTL = new Set(['ar']);

// 'pt-BR' → 'pt'、'zh-Hant-TW' → 'zh-TW' のように、対応している言語に寄せる（無ければ null）
export function normalize(code) {
  if (!code) return null;
  const c = String(code).toLowerCase();
  if (c.startsWith('zh')) return /hant|tw|hk|mo/.test(c) ? 'zh-TW' : null; // 簡体字は対象外（英語）
  const base = c.split(/[-_]/)[0];
  return DICT[base] ? base : null;
}

function detect() {
  try {
    const q = normalize(new URLSearchParams(location.search).get('lang'));
    if (q) return q;
  } catch {}
  try {
    const s = normalize(localStorage.getItem('catball-lang'));
    if (s) return s;
  } catch {}
  for (const l of (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language])) {
    const n = normalize(l);
    if (n) return n;
  }
  return 'en';
}

export let lang = detect();
export const t = () => DICT[lang];
export const sceneName = (id) => DICT[lang].scene[id] || id;

export function setLang(l) {
  lang = normalize(l) || 'en';
  try { localStorage.setItem('catball-lang', lang); } catch {}
  applyStatic();
}

// HTML の data-i18n / data-i18n-html を書きかえる
export function applyStatic() {
  const d = DICT[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.has(lang) ? 'rtl' : 'ltr';
  document.title = d.pageTitle;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = d[el.dataset.i18n]; });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = d[el.dataset.i18nHtml]; });
  document.querySelectorAll('[data-i18n-href]').forEach(el => { el.href = d[el.dataset.i18nHref]; });
  document.querySelectorAll('[data-i18n-aria]').forEach(el => { el.setAttribute('aria-label', d[el.dataset.i18nAria]); });
}
