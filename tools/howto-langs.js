// 遊び方ページ（howto.html・howto-<言語>.html）の上のメニューに、15言語の切り替えリンクを入れる。
// 各ページの <nav> の中の <!--LANGS-->…<!--/LANGS-->（初回は <!--LANGS--> だけ）を書きかえる
//   node tools/howto-langs.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const LANGS = [
  ['ja', '日本語', 'howto.html'], ['en', 'English'], ['ko', '한국어'], ['zh-TW', '繁體中文'], ['es', 'Español'],
  ['fr', 'Français'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['id', 'Bahasa Indonesia'],
  ['vi', 'Tiếng Việt'], ['th', 'ไทย'], ['tr', 'Türkçe'], ['ru', 'Русский'], ['ar', 'العربية'],
].map(([code, name, file]) => ({ code, name, file: file || `howto-${code}.html` }));

for (const me of LANGS) {
  const p = path.join(root, me.file);
  if (!fs.existsSync(p)) { console.log('ない:', me.file); continue; }
  let s = fs.readFileSync(p, 'utf8');
  const links = LANGS.filter(l => l !== me)
    .map(l => `<a href="${l.file}" lang="${l.code === 'zh-TW' ? 'zh-Hant' : l.code}" class="lang">${l.name}</a>`).join('');
  // ゲームの中で開いたとき（?embed=1）は、切り替えた先でも ?embed=1 を付ける
  const block = `<!--LANGS--><span class="langs">${links}</span><script>if(document.documentElement.classList.contains('embed'))document.querySelectorAll('nav a.lang').forEach(a=>a.href+='?embed=1')</script><!--/LANGS-->`;
  if (/<!--LANGS-->[\s\S]*?<!--\/LANGS-->/.test(s)) s = s.replace(/<!--LANGS-->[\s\S]*?<!--\/LANGS-->/, block);
  else if (s.includes('<!--LANGS-->')) s = s.replace('<!--LANGS-->', block);
  else throw new Error(me.file + ' に <!--LANGS--> がありません');
  if (!s.includes('.langs {')) s = s.replace('</style>', '  nav .langs { flex-basis: 100%; display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 12px; font-size: 13px; }\n</style>');
  fs.writeFileSync(p, s);
  console.log('OK', me.file);
}
