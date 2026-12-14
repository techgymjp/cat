// Google Play 用の画像を15言語分つくる
//   python3 -m http.server 8123 &
//   node tools/store-shots.js            … ゲーム画面の撮影＋15言語の画像づくり
//   node tools/store-shots.js --compose  … 撮影済みのゲーム画面（tools/.store-raw/）から画像づくりだけやり直す
//
// 出力（play-publisher が読む場所）
//   fastlane/metadata/android/<locale>/images/phoneScreenshots/1.png … 6.png（1080×1920・上にその言語の説明の帯）
//   fastlane/metadata/android/<locale>/images/featureGraphic.png      （1024×500・Google Play に登録済みのその言語のタイトル）
//
// ゲーム画面は、ja-JP は日本語版、それ以外は英語版（ゲームは日本語と英語だけに対応しているため）。
// 文字は Noto（Noto Sans CJK / Arabic / Thai など）で描く。Linux では fonts-noto-cjk と fonts-noto-core を入れておく
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const RAW = path.join(__dirname, '.store-raw');
const META = path.join(ROOT, 'fastlane', 'metadata', 'android');
const URL = 'http://localhost:8123/index.html';

// タイトルは Google Play に登録済みのもの（変えるときは Play Console の掲載文と合わせる）。
// 「:」の前を大きく、後ろを小さく描く
// cap はスクリーンショット 1〜6 の説明（1枚1文。1行目は白、2行目は黄色）
const L = {
  'ja-JP': {
    game: 'ja', title: ['猫ボール', 'ねこが家じゅうを転がる3Dランゲーム'], sep: '：',
    cap: [
      ['まるくなった猫が', '家の奥までころがる！'],
      ['キラキラを壊して', 'コンボで高得点！'],
      ['ジャンプで', 'テーブルの上を歩こう'],
      ['猫用扉をくぐって', '次の部屋へ'],
      ['寝ている先輩ネコを', '起こさないように…'],
      ['全20部屋をころがって', 'アクアリウム室をめざせ！'],
    ],
  },
  'en-US': {
    game: 'en', title: ['Neko Ball', '3D Cat Runner Game'],
    cap: [
      ['A curled-up cat', 'rolls through the house!'],
      ['Smash sparkly stuff', 'and chain combos!'],
      ['Jump up and', 'walk across the table'],
      ['Roll through the', 'cat flap to the next room'],
      ["Don't wake", 'the big sleeping cat…'],
      ['Roll through 20 rooms', 'to the aquarium!'],
    ],
  },
  'es-419': {
    game: 'en', title: ['Neko Ball', 'Gato corredor 3D'],
    cap: [
      ['Un gato hecho bolita', '¡rueda por toda la casa!'],
      ['¡Rompe cosas brillantes', 'y encadena combos!'],
      ['Salta y camina', 'sobre la mesa'],
      ['Pasa por la gatera', 'al siguiente cuarto'],
      ['No despiertes', 'al gato grande dormido…'],
      ['¡Recorre 20 cuartos', 'hasta el acuario!'],
    ],
  },
  'pt-BR': {
    game: 'en', title: ['Neko Ball', 'Gato Corredor 3D'],
    cap: [
      ['Um gato enroladinho', 'rola pela casa toda!'],
      ['Quebre coisas brilhantes', 'e faça combos!'],
      ['Pule e ande', 'em cima da mesa'],
      ['Passe pela portinha de gato', 'até o próximo cômodo'],
      ['Não acorde', 'o gatão dormindo…'],
      ['Role por 20 cômodos', 'até o aquário!'],
    ],
  },
  'de-DE': {
    game: 'en', title: ['Neko Ball', '3D-Katzen-Runner'],
    cap: [
      ['Eine eingerollte Katze', 'rollt durchs ganze Haus!'],
      ['Zerschlag glitzernde Sachen', 'und sammle Kombos!'],
      ['Spring hoch und lauf', 'über den Tisch'],
      ['Roll durch die Katzenklappe', 'ins nächste Zimmer'],
      ['Weck die große Katze', 'bloß nicht auf…'],
      ['Roll durch 20 Zimmer', 'bis zum Aquarium!'],
    ],
  },
  'fr-FR': {
    game: 'en', title: ['Neko Ball', 'chat roulant 3D'], sep: ' :',
    cap: [
      ['Un chat roulé en boule', 'traverse toute la maison !'],
      ['Casse les objets qui brillent', 'et enchaîne les combos !'],
      ['Saute et marche', 'sur la table'],
      ['Passe par la chatière', 'vers la pièce suivante'],
      ['Ne réveille pas', 'le gros chat endormi…'],
      ['Traverse 20 pièces', 'jusqu’à l’aquarium !'],
    ],
  },
  'it-IT': {
    game: 'en', title: ['Neko Ball', 'gatto runner 3D'],
    cap: [
      ['Un gatto arrotolato', 'rotola per tutta la casa!'],
      ['Rompi gli oggetti luccicanti', 'e concatena le combo!'],
      ['Salta e cammina', 'sopra il tavolo'],
      ['Passa dalla gattaiola', 'alla stanza successiva'],
      ['Non svegliare', 'il gattone che dorme…'],
      ['Attraversa 20 stanze', 'fino all’acquario!'],
    ],
  },
  'ko-KR': {
    game: 'en', title: ['고양이 볼', '3D 고양이 러너 게임'],
    cap: [
      ['몸을 동그랗게 만 고양이가', '집 안을 데굴데굴 굴러가요!'],
      ['반짝이는 물건을 부수고', '콤보를 이어가요!'],
      ['점프해서', '테이블 위를 걸어요'],
      ['고양이 문을 지나', '다음 방으로 가요'],
      ['잠자는 큰 고양이를', '깨우지 않게 조심해요…'],
      ['20개의 방을 지나', '아쿠아리움까지 가요!'],
    ],
  },
  'zh-TW': {
    game: 'en', title: ['貓咪球', '3D貓咪跑酷遊戲'], sep: '：',
    cap: [
      ['縮成一團的貓咪', '滾遍整個家！'],
      ['打破閃亮亮的東西', '連擊拿高分！'],
      ['跳起來', '在桌子上走'],
      ['穿過貓門', '前往下一個房間'],
      ['小心別吵醒', '正在睡覺的大貓…'],
      ['穿越20個房間', '直達水族館！'],
    ],
  },
  id: {
    game: 'en', title: ['Neko Ball', 'Game Kucing Lari 3D'],
    cap: [
      ['Kucing yang meringkuk', 'menggelinding keliling rumah!'],
      ['Hancurkan benda berkilau', 'dan raih kombo!'],
      ['Lompat dan berjalan', 'di atas meja'],
      ['Lewati pintu kucing', 'ke ruangan berikutnya'],
      ['Jangan bangunkan', 'kucing besar yang tidur…'],
      ['Lewati 20 ruangan', 'sampai ke akuarium!'],
    ],
  },
  'ru-RU': {
    game: 'en', title: ['Neko Ball', '3D-раннер с котом'],
    cap: [
      ['Кот, свернувшийся клубком,', 'катится по всему дому!'],
      ['Разбивай блестящие вещи', 'и собирай комбо!'],
      ['Прыгай и гуляй', 'по столу'],
      ['Прокатись через дверцу', 'в следующую комнату'],
      ['Не разбуди', 'большого спящего кота…'],
      ['Прокатись через 20 комнат', 'до самого аквариума!'],
    ],
  },
  vi: {
    game: 'en', title: ['Neko Ball', 'Game mèo chạy 3D'],
    cap: [
      ['Chú mèo cuộn tròn', 'lăn khắp ngôi nhà!'],
      ['Phá đồ lấp lánh', 'và nối combo!'],
      ['Nhảy lên và đi', 'trên mặt bàn'],
      ['Lăn qua cửa mèo', 'sang phòng kế tiếp'],
      ['Đừng đánh thức', 'chú mèo lớn đang ngủ…'],
      ['Băng qua 20 căn phòng', 'đến phòng thủy cung!'],
    ],
  },
  'tr-TR': {
    game: 'en', title: ['Neko Ball', '3D Kedi Koşusu'],
    cap: [
      ['Top olmuş bir kedi', 'evin içinde yuvarlanıyor!'],
      ['Parlayan eşyaları kır', 've kombo yap!'],
      ['Zıpla ve', 'masanın üstünde yürü'],
      ['Kedi kapısından geçip', 'sonraki odaya yuvarlan'],
      ['Uyuyan büyük kediyi', 'uyandırma…'],
      ['20 odadan geçip', 'akvaryuma ulaş!'],
    ],
  },
  th: {
    game: 'en', title: ['Neko Ball', 'เกมแมววิ่ง 3D'],
    cap: [
      ['แมวขดตัวกลม', 'กลิ้งไปทั่วบ้าน!'],
      ['ทุบของที่เป็นประกาย', 'แล้วต่อคอมโบ!'],
      ['กระโดดขึ้นไป', 'เดินบนโต๊ะ'],
      ['กลิ้งผ่านประตูแมว', 'ไปห้องถัดไป'],
      ['ระวังอย่าปลุก', 'แมวตัวใหญ่ที่กำลังหลับ…'],
      ['กลิ้งผ่าน 20 ห้อง', 'ไปให้ถึงห้องอะควาเรียม!'],
    ],
  },
  ar: {
    game: 'en', rtl: true, title: ['Neko Ball', 'لعبة قط يجري 3D'],
    cap: [
      ['قط ملتف على شكل كرة', 'يتدحرج في أرجاء المنزل!'],
      ['حطّم الأشياء اللامعة', 'وحقّق سلسلة كومبو!'],
      ['اقفز وامشِ', 'فوق الطاولة'],
      ['تدحرج عبر باب القطط', 'إلى الغرفة التالية'],
      ['لا توقظ', 'القط الكبير النائم…'],
      ['تدحرج عبر 20 غرفة', 'حتى تصل إلى حوض الأسماك!'],
    ],
  },
};

// 言語ごとのフォント（Noto 系）。HTML の lang でも字形を選ばせる
const FONT = {
  'ja-JP': "'Noto Sans CJK JP'", 'ko-KR': "'Noto Sans CJK KR'", 'zh-TW': "'Noto Sans CJK TC'",
  th: "'Noto Sans Thai','Noto Sans'", ar: "'Noto Sans Arabic','Noto Sans'",
};
// style 属性は " で囲むので、フォント名は ' で囲む
const fontOf = (loc) => (FONT[loc] || "'Noto Sans'") + ",'Noto Sans CJK JP',sans-serif";
const htmlLang = (loc) => loc.split('-')[0] === 'zh' ? 'zh-Hant' : loc;

const BAND = 112;   // 説明の帯の高さ（CSS px。画像では 3 倍）。ゲームの HUD はこの下にずらして撮る

// ---------- 1. ゲーム画面を撮る（説明の帯なし） ----------
async function hudDown(p) {
  await p.evaluate((band) => {
    const hud = document.getElementById('hud'); if (hud) hud.style.top = band + 'px';
    const combo = document.getElementById('combo'); if (combo) combo.style.top = (band + 58) + 'px';
    const lb = document.getElementById('langBtn'); if (lb) lb.style.visibility = 'hidden';
    // Web 版だけの Google Play へのリンクはアプリにないので写さない
    for (const id of ['playLink']) { const e = document.getElementById(id); if (e) e.style.display = 'none'; }
    document.querySelectorAll('.play-tm').forEach(e => { e.style.display = 'none'; });
  }, BAND);
}

// ゲームの時間を進めて、条件を満たしたら止める（描画は止めたまま）
async function runUntil(p, cond, opts = {}) {
  return p.evaluate(({ cond, opts }) => {
    const c = window.__catball, s = c.state;
    const f = new Function('c', 's', 'return (' + cond + ')');
    for (let i = 0; i < (opts.max || 20000); i++) {
      if (f(c, s)) return true;
      const part = c.rooms().map(r => r.partition).filter(q => q && !q.passed).sort((a, b) => b.z - a.z)[0];
      if (part && s.z - part.z < 14) s.x = part.fx; // 猫用扉は通す
      if (opts.fast) s.z -= opts.fast;
      c.step(1 / 60);
    }
    return false;
  }, { cond, opts });
}
async function show(p, ms = 450) { await p.evaluate(() => window.__catball.sim(false)); await p.waitForTimeout(ms); }
async function hold(p) { await p.evaluate(() => window.__catball.sim(true)); }

async function captureGame(b, lang) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, locale: lang === 'ja' ? 'ja-JP' : 'en-US' });
  const p = await ctx.newPage();
  await p.goto(URL + '?lang=' + lang);
  await p.waitForFunction(() => !document.getElementById('startBtn').disabled, null, { timeout: 180000 });
  const shot = async (n) => { await hudDown(p); await p.screenshot({ path: path.join(RAW, `${lang}-${n}.png`) }); };

  // 1. タイトル
  await shot(1);

  // 2. コンボ：壊せる物に向かって進み、コンボ表示が出たら撮る
  await p.evaluate(() => { const c = window.__catball; c.god = true; c.startGame(); c.sim(true); });
  let ok = false;
  for (let k = 0; k < 40 && !ok; k++) {
    await p.evaluate(() => {
      const c = window.__catball, s = c.state;
      for (let i = 0; i < 30; i++) {
        const o = c.obstacles().filter(o => o.kind === 'break' && o.y0 === 0 && o.z < s.z && s.z - o.z < 12).sort((a, b) => b.z - a.z)[0];
        const part = c.rooms().map(r => r.partition).filter(q => q && !q.passed).sort((a, b) => b.z - a.z)[0];
        if (part && s.z - part.z < 14) s.x = part.fx; else if (o) s.x = Math.max(-3.5, Math.min(3.5, o.x));
        c.step(1 / 60);
        if (s.combo >= 3) return;
      }
    });
    ok = await p.evaluate(() => window.__catball.state.combo >= 2);
  }
  await show(p, 250); await shot(2); await hold(p);

  // 3. ジャンプして家具の上：前方の乗れる家具に合わせてジャンプし、上に乗ったところ
  await p.evaluate(() => {
    const c = window.__catball, s = c.state;
    for (let i = 0; i < 20000; i++) {
      const pl = c.obstacles().filter(o => o.kind === 'platform' && !o.full && o.h > 1 && o.h < 2.6 && o.z < s.z).sort((a, b) => b.z - a.z)[0];
      if (pl && s.z - (pl.z + pl.d / 2) < 7 && s.z - (pl.z + pl.d / 2) > 4.5 && s.grounded) { s.x = pl.x; c.input.jumpQueued = true; }
      if (!s.onFloor && s.grounded && s.y > 1) { for (let k = 0; k < 8; k++) c.step(1 / 60); return; }
      c.step(1 / 60);
    }
  });
  await show(p); await shot(3); await hold(p);

  // 4. 猫用扉：扉の6ユニット手前
  await runUntil(p, "(() => { const part = c.rooms().map(r => r.partition).filter(q => q && !q.passed).sort((a, b) => b.z - a.z)[0]; return part && s.onFloor && s.z - part.z < 7 && s.z - part.z > 5; })()");
  await show(p); await shot(4); await hold(p);

  // 5. 先輩ネコ：茶の間で、寝ている先輩ネコが前にいるところ
  await runUntil(p, "(() => { const o = c.obstacles().find(o => o.gimmick === 'cat' && !o.awake && o.z < s.z && s.z - o.z < 9 && s.z - o.z > 6); if (o) s.x = o.x > 0 ? o.x - 2.6 : o.x + 2.6; return !!o; })()", { max: 60000 });
  await show(p); await shot(5); await hold(p);

  // 6. アクアリウム室（20部屋目）まで早送り
  await runUntil(p, "(() => { const cur = c.rooms().find(r => Math.abs(r.z - s.z) <= 12); return cur && cur.info.scene.id === 'aquarium' && cur.info.segIdx === 0 && s.z - cur.z < 9; })()", { fast: 1.5, max: 200000 });
  await p.evaluate(() => { const c = window.__catball, s = c.state; s.x = 0; for (let i = 0; i < 40; i++) c.step(1 / 60); });
  await show(p, 900); await shot(6);
  await ctx.close();
}

// フィーチャーグラフィックの背景（茶の間・文字なし）
async function captureFeature(b) {
  const ctx = await b.newContext({ viewport: { width: 1024, height: 500 }, locale: 'en-US' });
  const p = await ctx.newPage();
  await p.goto(URL + '?lang=en');
  await p.waitForFunction(() => !document.getElementById('startBtn').disabled, null, { timeout: 180000 });
  await p.evaluate(() => { const c = window.__catball; c.god = true; c.startGame(); c.sim(true); });
  await runUntil(p, "(() => { const cur = c.rooms().find(r => Math.abs(r.z - s.z) <= 12); return cur && cur.info.scene.id === 'chanoma' && cur.info.segIdx === 1; })()", { fast: 1, max: 100000 });
  await show(p, 900);
  await p.evaluate(() => { for (const id of ['hud', 'combo', 'banner']) document.getElementById(id).style.display = 'none'; });
  await p.screenshot({ path: path.join(RAW, 'feature.png') });
  await ctx.close();
}

// ---------- 2. 言語ごとに文字を入れる ----------
const dataUrl = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

async function compose(b) {
  const shotPage = await (await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 })).newPage();
  const fgPage = await (await b.newContext({ viewport: { width: 1024, height: 500 } })).newPage();
  for (const [loc, d] of Object.entries(L)) {
    const dir = path.join(META, loc, 'images');
    const ss = path.join(dir, 'phoneScreenshots');
    fs.rmSync(ss, { recursive: true, force: true });
    fs.mkdirSync(ss, { recursive: true });
    const font = fontOf(loc), dirAttr = d.rtl ? 'rtl' : 'ltr';

    // スクリーンショット：上に説明の帯。1行に収まるよう文字の大きさを自動で下げる
    for (let n = 1; n <= 6; n++) {
      const lines = d.cap[n - 1];
      await shotPage.setContent(`<!doctype html><html lang="${htmlLang(loc)}" dir="${dirAttr}"><body style="margin:0;width:360px;height:640px;overflow:hidden;background:url(${dataUrl(path.join(RAW, `${d.game}-${n}.png`))}) 0 0/360px 640px">
        <div id="cap" style="position:fixed;left:0;right:0;top:0;height:${BAND}px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;padding:0 14px;text-align:center;color:#fff;font-weight:800;line-height:1.3;background:linear-gradient(rgba(40,22,8,.92),rgba(40,22,8,.7));text-shadow:0 2px 0 rgba(0,0,0,.4);font-family:${font}">
        ${lines.map((l, i) => `<div class="l" style="white-space:nowrap;font-size:27px;${i === 1 ? 'color:#ffcf6e' : ''}">${esc(l)}</div>`).join('')}
        </div></body></html>`);
      await shotPage.evaluate(async () => {
        await document.fonts.ready;
        const max = 360 - 28;
        let fs = 27;
        const ls = [...document.querySelectorAll('.l')];
        const fit = () => ls.every(e => e.scrollWidth <= max);
        while (!fit() && fs > 16) { fs -= .5; ls.forEach(e => { e.style.fontSize = fs + 'px'; }); }
      });
      await shotPage.screenshot({ path: path.join(ss, `${n}.png`) });
    }

    // フィーチャーグラフィック：その言語の登録済みタイトル。右から左の言語は文字を右側に置く
    const [big, sub] = d.title;
    const grad = d.rtl ? '270deg' : '90deg';
    await fgPage.setContent(`<!doctype html><html lang="${htmlLang(loc)}" dir="${dirAttr}"><body style="margin:0;width:1024px;height:500px;overflow:hidden;background:url(${dataUrl(path.join(RAW, 'feature.png'))}) 0 0/1024px 500px;">
      <div style="position:fixed;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;padding:0 60px;background:linear-gradient(${grad},rgba(30,16,6,.88) 0%,rgba(30,16,6,.6) 48%,rgba(30,16,6,0) 72%);font-family:${font}">
        <div id="big" style="font-size:96px;font-weight:900;color:#ffcf6e;text-shadow:0 6px 0 #b5651d;white-space:nowrap;line-height:1.15"><bdi>${esc(big)}</bdi><span style="font-size:.5em;color:#ffe3a8">${esc(d.sep || ':')}</span></div>
        <div id="sub" style="font-size:40px;font-weight:800;color:#fff;margin-top:12px;white-space:nowrap;text-shadow:0 3px 0 rgba(0,0,0,.45)">${esc(sub)}</div>
      </div></body></html>`);
    await fgPage.evaluate(async () => {
      await document.fonts.ready;
      const max = 1024 * .62;
      for (const [id, min] of [['big', 50], ['sub', 22]]) {
        const e = document.getElementById(id);
        let fs = parseFloat(e.style.fontSize);
        while (e.scrollWidth > max && fs > min) { fs -= 1; e.style.fontSize = fs + 'px'; }
      }
    });
    await fgPage.screenshot({ path: path.join(dir, 'featureGraphic.png') });
    console.log(loc, 'OK');
  }
}

(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  if (!process.argv.includes('--compose')) {
    fs.mkdirSync(RAW, { recursive: true });
    // --only=en などで撮り直す言語を絞れる（写りが悪いときの撮り直し用）
    const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7);
    for (const lang of ['ja', 'en']) if (!only || only === lang) await captureGame(b, lang);
    if (!only) await captureFeature(b);
  }
  await compose(b);
  await b.close();
  console.log('fastlane/metadata/android/ に書き出しました');
})();
