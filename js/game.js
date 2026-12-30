import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SEG_LEN, SEG_COUNT, HALF_W, PLAY_X, LANES, FLAP_W, pick, rand, disposeTree } from './util.js';
import { SCENES, sceneAt, buildRoom, buildRoomSteps, wallItemFrom } from './scenes.js';
import { createCat, BALL_R } from './cat.js';
import { t, sceneName, lang, setLang, applyStatic, LANGS } from './i18n.js';
const tr = t; // update() の中では t が経過時間の変数名と重なるので別名で使う
import { startBgm, stopBgm, setBgmTempo, toggleMute, isMuted, prepareBgm } from './bgm.js';

const GRAVITY = 30;
const JUMP_V = 13.5;

// ---------- 描画まわり ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
const MOBILE = matchMedia('(pointer: coarse)').matches; // スマホ・タブレット
renderer.setPixelRatio(Math.min(devicePixelRatio, MOBILE ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = MOBILE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xd9cdb8);
scene.fog = new THREE.Fog(0xd9cdb8, 40, 130);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.45;

const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.1, 400);

scene.add(new THREE.HemisphereLight(0xfff4e0, 0x7a5c40, 1.0));
const sun = new THREE.DirectionalLight(0xffecd0, 1.6);
sun.castShadow = true;
sun.shadow.mapSize.set(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048);
sun.shadow.bias = -0.0005;
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 14, bottom: -14, near: 1, far: 50 });
scene.add(sun, sun.target);

// ---------- ネコ ----------
const { cat, ballForm, ballSpin, catForm, legs, tail } = createCat();
scene.add(cat);
const blob = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 0.9, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: .25, depthWrite: false }));
blob.rotation.x = -Math.PI / 2;
scene.add(blob);

// ---------- ワールド ----------
const rooms = [];      // { group, partition, z, info }
let obstacles = [];    // { mesh, w, h, d, x, z, y0, kind, full }
let roomIndex = 0;

// 壊せる物の目印：上にキラキラ、足もとにほんのり光
const sparkleTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,230,1)'); grd.addColorStop(.25, 'rgba(255,230,120,.8)'); grd.addColorStop(1, 'rgba(255,200,60,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,240,1)';
  g.beginPath(); g.moveTo(32, 0); g.lineTo(36, 28); g.lineTo(64, 32); g.lineTo(36, 36); g.lineTo(32, 64); g.lineTo(28, 36); g.lineTo(0, 32); g.lineTo(28, 28); g.closePath(); g.fill();
  return new THREE.CanvasTexture(c);
})();
const glowTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,215,90,.95)'); grd.addColorStop(1, 'rgba(255,200,80,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const sparkleMat = new THREE.SpriteMaterial({ map: sparkleTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const glowMat = new THREE.MeshBasicMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const glowGeo = new THREE.PlaneGeometry(1, 1);
function addMarker(rec) {
  const m = new THREE.Group();
  const sp = new THREE.Sprite(sparkleMat); sp.scale.setScalar(.7); sp.position.y = rec.h + .45; m.add(sp);
  const sp2 = new THREE.Sprite(sparkleMat); sp2.scale.setScalar(.4); sp2.position.set(rec.w * .4, rec.h * .6, 0); m.add(sp2);
  const gl = new THREE.Mesh(glowGeo, glowMat); gl.rotation.x = -Math.PI / 2; gl.position.y = .03;
  gl.scale.set(Math.max(rec.w, 1) * 2.2, Math.max(rec.d, 1) * 2.2, 1); m.add(gl);
  m.position.set(rec.x, rec.y0, rec.z);
  m.userData = { sp, sp2, phase: Math.random() * 6 };
  scene.add(m);
  rec.marker = m;
}
function removeMarker(o) { if (o.marker) { scene.remove(o.marker); o.marker = null; } }

function addObstacle(o, x, z, y0 = 0, kind = 'break', full = false) {
  o.mesh.position.set(x, y0, z);
  scene.add(o.mesh);
  const rec = { ...o, x, z, y0, kind, full };
  if (kind === 'break') addMarker(rec);
  obstacles.push(rec);
  return rec;
}
function removeObstacle(o) { scene.remove(o.mesh); disposeTree(o.mesh); removeMarker(o); }

function putSmalls(sc, plat, alongX) {
  const len = alongX ? plat.w - 1 : plat.d;
  const n = Math.floor(len / 2);
  for (let k = 0; k < n; k++) {
    if (Math.random() > .75) continue;
    const it = pick(sc.smalls)();
    const off = -len / 2 + 1 + k * 2 + rand(-.3, .3);
    const x = alongX ? plat.x + off : plat.x + rand(-.3, .3) * (plat.w > 1.5 ? 1 : 0);
    const z = alongX ? plat.z + rand(-.3, .3) : plat.z + plat.d / 2 - 1 - k * 2;
    addObstacle(it, x, z, plat.h);
  }
}

function spawnContent(info, zCenter, difficulty, roomGroup, idx) {
  const firstLap = idx < FIRST_LAP_SEGS;
  if (idx === 0) return; // 最初の部屋は安全
  const sc = info.scene;
  const top = zCenter + SEG_LEN / 2 - (info.isStart ? 11 : 1); // 猫用扉をくぐった直後は何も置かない
  const bottom = zCenter - SEG_LEN / 2 + (info.isEnd ? 16 : 1); // 猫用扉の手前は空けておく（高い家具から降りて、扉にねらいを合わせる余裕）
  const rows = 2 + Math.min(2, difficulty * 0.5 | 0);
  const slot = (top - bottom) / rows;
  let barrierRow = -1;
  if (sc.id === 'genkan' && info.segIdx === 1) barrierRow = 0;               // 上がり框
  else if (sc.barriers && Math.random() < sc.barrierRate) barrierRow = Math.random() * rows | 0;
  // 猫用扉の手前の列には通せんぼ家具を置かない（高い家具から降りる途中に扉に着かないように）
  if (info.isEnd && barrierRow === rows - 1) barrierRow = rows > 1 && !(sc.id === 'genkan') ? 0 : -1;
  if (sc.id === 'genkan' && info.segIdx === 1) barrierRow = 0;
  let gimmickRow = -1;
  // 通せんぼ家具と仕掛けは同じ区画に重ねない
  if (sc.gimmicks && barrierRow < 0 && Math.random() < sc.gimmickRate) {
    gimmickRow = Math.random() * rows | 0;
    if (gimmickRow === barrierRow) gimmickRow = (gimmickRow + 1) % rows;
    if (gimmickRow === barrierRow) gimmickRow = -1;
  }

  for (let r = 0; r < rows; r++) {
    const z = top - (r + 0.5) * slot;
    if (r === barrierRow) {
      const b = addObstacle(pick(sc.barriers)(), 0, z, 0, 'platform', true);
      if (sc.id !== 'genkan') putSmalls(sc, b, true);
      continue;
    }
    const free = Math.random() * 3 | 0;
    const others = [0, 1, 2].filter(i => i !== free).sort(() => Math.random() - .5);
    if (r === gimmickRow) {
      const gm = pick(sc.gimmicks)();
      const x = gm.gimmick === 'dog'
        ? (Math.random() < .5 ? -1 : 1) * (PLAY_X - gm.w / 2)
        : THREE.MathUtils.clamp(LANES[others[0]], -PLAY_X + gm.w / 2, PLAY_X - gm.w / 2);
      if (firstLap) gm.gentle = true; // 1周目はやさしく（掃除機は追いかけてこない）
      addObstacle(gm, x, z, 0, gm.kind);
      if (gm.gimmick === 'puddle') { // 滑った先に障害物
        const ob = pick(sc.obstacles)();
        addObstacle(ob, THREE.MathUtils.clamp(LANES[others[1]], -PLAY_X + ob.w / 2, PLAY_X - ob.w / 2), z - gm.d / 2 - 2.5, 0, ob.breakable ? 'break' : 'platform');
      }
      continue;
    }
    if (Math.random() < sc.platformRate) {
      const o = pick(sc.platforms)(slot - 1.5);
      let x = THREE.MathUtils.clamp(LANES[others[0]], -PLAY_X + o.w / 2, PLAY_X - o.w / 2);
      if (o.edge) {
        // ベッドなどは壁にぴったりつける（重なる壁ぎわ家具は片づける）
        const side = Math.random() < .5 ? -1 : 1;
        x = side * (HALF_W - o.w / 2 - .05);
        for (const wi of roomGroup.userData.wallItems) {
          if (wi.side === side && wi.z1 + zCenter > z - o.d / 2 - .3 && wi.z0 + zCenter < z + o.d / 2 + .3) wi.obj.visible = false;
        }
      }
      if (o.mesh.userData.flipWithLane && x < 0) o.mesh.rotation.y = Math.PI;
      const p = addObstacle(o, x, z, 0, 'platform');
      putSmalls(sc, p, false);
      if (Math.random() < .3 + difficulty * .05) {
        const ob = pick(sc.obstacles)();
        addObstacle(ob, THREE.MathUtils.clamp(LANES[others[1]], -PLAY_X + ob.w / 2, PLAY_X - ob.w / 2), z + rand(-1, 1), 0, ob.breakable ? 'break' : 'platform');
      }
    } else {
      const count = Math.random() < 0.35 + difficulty * 0.05 ? 2 : 1;
      for (const li of others.slice(0, count)) {
        const o = pick(sc.obstacles)();
        addObstacle(o, THREE.MathUtils.clamp(LANES[li] + rand(-.3, .3), -PLAY_X + o.w / 2, PLAY_X - o.w / 2), z, 0, o.breakable ? 'break' : 'platform');
      }
    }
  }
}

// 部屋の組み立ては「ジョブ」にして、毎フレーム少しずつ進める（部屋が変わる瞬間に止まらないように）。
// 新しい部屋はずっと先（6部屋先）に置くので、見えるまでに組み立てが終わる。
const jobs = []; // { room, it }
function placeRoom(room, z) {
  const idx = roomIndex++;
  const info = sceneAt(idx);
  // 最初の3枚の猫用扉は広め
  if (info.isStart && idx > 0) doorCount++;
  const flapW = doorCount <= 3 ? 2.6 : FLAP_W;
  const old = room.group;
  room.group = null; room.partition = null;
  room.z = z; room.info = info;
  const difficulty = state.distance / 150;
  jobs.push({
    room,
    it: (function* () {
      if (old) { scene.remove(old); disposeTree(old); yield; }
      const steps = buildRoomSteps(info, pick(LANES), flapW);
      let r;
      while (!(r = steps.next()).done) yield;
      const built = r.value;
      built.group.position.z = z;
      if (built.partition) Object.assign(built.partition, { z: z + SEG_LEN / 2, angle: 0, av: 0, passed: false, sceneId: info.scene.id });
      scene.add(built.group);
      room.group = built.group;
      room.partition = built.partition;
      yield;
      spawnContent(info, z, difficulty, room.group, idx);
    })(),
  });
}
// 1フレームに使う時間（ミリ秒）の範囲でジョブを進める。budget = Infinity なら全部終わらせる
function runJobs(budget) {
  const t0 = performance.now();
  while (jobs.length && performance.now() - t0 < budget) {
    if (jobs[0].it.next().done) jobs.shift();
  }
}

let worldFresh = false;
let doorCount = 0;
const FIRST_LAP_SEGS = SCENES.reduce((a, sc) => a + sc.segs, 0);
function resetWorld() {
  doorCount = 0;
  for (const o of obstacles) removeObstacle(o);
  for (const d of debris) { scene.remove(d.obj); disposeTree(d.obj); }
  obstacles = []; debris = [];
  roomIndex = 0;
  if (!rooms.length) for (let i = 0; i < SEG_COUNT; i++) rooms.push({ group: null, z: 0 });
  jobs.length = 0;
  rooms.forEach((r, i) => placeRoom(r, -i * SEG_LEN + SEG_LEN / 2 - 4));
  runJobs(Infinity);
}

// 次に通る猫用扉
function nextPartition() {
  let best = null;
  for (const r of rooms) if (r.partition && !r.partition.passed && (!best || r.partition.z > best.z)) best = r.partition;
  return best;
}

// ---------- 状態 ----------
const state = {
  running: false, x: 0, y: 0, z: 0, vy: 0, vx: 0, speed: 12, distance: 0, smash: 0, smashPts: 0,
  combo: 0, comboTimer: 0, maxCombo: 0, room: 1,
  invincible: 0, grounded: true, onFloor: true, roll: 0, shake: 0,
};
const input = { left: false, right: false, jumpQueued: false, dragX: null };
const $ = (id) => document.getElementById(id);
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
let best = Number(lsGet('catball-best') || 0);
const score = () => Math.floor(state.distance) + state.smashPts;
let bestReach = Number(lsGet('catball-reach') || 1);
const COMBO_TIME = 2.5; // この秒数以内に次を壊すとコンボがつながる

// n部屋目が何周目のどの場面か（2周目からは玄関をとばす）
function roomAt(n) {
  const N = SCENES.length;
  if (n <= N) return { lap: 1, id: SCENES[n - 1].id };
  const m = n - N - 1;
  return { lap: 2 + Math.floor(m / (N - 1)), id: SCENES[1 + m % (N - 1)].id };
}
const roomText = (n) => { const r = roomAt(n); return t().roomTxt(n, r.lap, sceneName(r.id)); };
function showFarthest() { $('farthest').textContent = bestReach > 1 ? t().farthest(roomText(bestReach)) : ''; }

// 壊したときの「+60」表示（壊した物の上に出す）
const popV = new THREE.Vector3();
function popup(text, pos) {
  popV.copy(pos).project(camera);
  const el = document.createElement('span');
  el.className = 'pop'; el.textContent = text;
  el.style.left = ((popV.x + 1) / 2 * innerWidth) + 'px';
  el.style.top = ((1 - popV.y) / 2 * innerHeight - 20) + 'px';
  $('pops').appendChild(el);
  setTimeout(() => el.remove(), 950);
}

function startGame() {
  if (!ready) return;
  prepareSounds();
  Object.assign(state, { running: true, x: 0, y: 0, z: 0, vy: 0, vx: 0, speed: 12, distance: 0, smash: 0, smashPts: 0, combo: 0, comboTimer: 0, maxCombo: 0, room: 1, invincible: 0, grounded: true, onFloor: true, roll: 0, slip: 0, paused: false, revives: 0 });
  if (!worldFresh) resetWorld(); // ふつうはゲームオーバー画面のあいだに作り直し済み
  worldFresh = false;
  clock.getDelta();
  $('title').classList.add('hidden');
  $('hud').classList.remove('hidden'); // タイトル画面では上の表示を隠しておく
  $('over').classList.add('hidden');
  $('pause').classList.add('hidden');
  closeHowto(true);
  updateHud();
  showBanner(sceneName('genkan'));
  try { startBgm(audio()); } catch {}
  sfx(660, .08); sfx(880, .1, .08);
}

function gameOver() {
  state.crashed = false;
  const sc = score();
  if (sc > best) { best = sc; lsSet('catball-best', best); }
  const here = sceneName(rooms.reduce((a, r) => (Math.abs(r.z - state.z) < Math.abs(a.z - state.z) ? r : a)).info.scene.id);
  $('result').innerHTML = t().result(here, t().cause[state.cause] || t().cause.bump, Math.floor(state.distance), state.smash, sc);
  const newReach = state.room > bestReach;
  if (newReach) { bestReach = state.room; lsSet('catball-reach', bestReach); }
  $('reach').innerHTML = t().reached(roomText(state.room)) + (newReach && state.room > 1 ? '　' + t().newRecord : '') + '<br>' + t().maxCombo(state.maxCombo) + (state.revives ? '　' + t().revived(state.revives) : '');
  $('best').textContent = t().best(best) + '　/　' + t().farthest(roomText(bestReach));
  state.combo = 0; state.comboTimer = 0;
  showFarthest();
  setupShare(sceneName(roomAt(state.room).id), state.room, sc, state.maxCombo, state.revives);
  $('over').classList.remove('hidden');
  sfx(400, .15); sfx(300, .2, .15); sfx(200, .35, .35);
  // 次のプレイ用の家を、ゲームオーバー画面のあいだに作り直しておく（スタート時の引っかかり防止）
  setTimeout(() => {
    if (state.running) return;
    Object.assign(state, { x: 0, y: 0, z: 0, vy: 0, vx: 0, distance: 0, grounded: true, onFloor: true, slip: 0 });
    resetWorld();
    worldFresh = true;
  }, 700);
}

// ---------- 結果のシェア ----------
// 共有する URL は Web 版（GitHub Pages）
const SHARE_URL = 'https://techgymjp.github.io/cat/';
const shareUrl = () => SHARE_URL + (lang === 'ja' ? '' : '?lang=' + lang); // 日本語以外は、その言語で開くリンク
function setupShare(place, n, sc, combo, revives = 0) {
  const text = t().shareText(place, n, sc, combo, revives);
  const tagList = [t().hashtags, 'techgym'];            // どの言語でも #techgym を付ける
  const tags = tagList.map(x => '#' + x).join(' ');
  const url = shareUrl();
  const enc = encodeURIComponent;
  $('shareX').href = `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(url)}&hashtags=${enc(tagList.join(','))}`;
  $('shareLine').href = `https://social-plugins.line.me/lineit/share?url=${enc(url)}&text=${enc(`${text} ${tags}`)}`;
  $('shareFb').href = `https://www.facebook.com/sharer/sharer.php?u=${enc(url)}`;
  const nativeBtn = $('shareNative');
  // アプリでは Android の共有メニュー（@capacitor/share）、Web ではブラウザの共有メニューが使えるときだけ出す
  const nativeShare = plugin('Share');
  nativeBtn.hidden = !nativeShare && !navigator.share;
  nativeBtn.onclick = () => {
    const data = { title: t().title, text: `${text} ${tags}`, url };
    if (nativeShare) nativeShare.share({ ...data, dialogTitle: t().shareDialog }).catch(() => {});
    else navigator.share(data).catch(() => {});
  };
  const copyBtn = $('shareCopy');
  copyBtn.textContent = t().copyLink;
  copyBtn.onclick = async () => {
    const all = `${text} ${tags} ${url}`;
    try { await navigator.clipboard.writeText(all); }
    catch { const ta = document.createElement('textarea'); ta.value = all; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); }
    copyBtn.textContent = t().copied;
    setTimeout(() => { copyBtn.textContent = t().copyLink; }, 1500);
  };
}

function updateHud() {
  $('room').textContent = state.room;
  $('smash').textContent = state.smash;
  $('dist').textContent = Math.floor(state.distance);
}

let bannerTimer = 0;
function showBanner(text) {
  const b = $('banner');
  b.textContent = t().banner(text);
  b.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => b.classList.remove('show'), 1800);
}

// ---------- サウンド ----------
let actx = null;
const audio = () => actx = actx || new (window.AudioContext || window.webkitAudioContext)();
function sfx(freq, dur, delay = 0, type = 'square', vol = 0.06) {
  try {
    const ac = audio(), t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
  } catch {}
}
// 「にゃお」：音程が上がって下がる声を、母音のフォルマントを動かして合成
function meow() {
  try {
    const ac = audio(), t = ac.currentTime, dur = rand(.42, .55), base = rand(520, 640);
    const src = ac.createOscillator(); src.type = 'sawtooth';
    src.frequency.setValueAtTime(base * .8, t);
    src.frequency.linearRampToValueAtTime(base * 1.35, t + dur * .3);   // にゃ
    src.frequency.linearRampToValueAtTime(base * .75, t + dur);         // お
    const vib = ac.createOscillator(), vibG = ac.createGain();
    vib.frequency.value = 7; vibG.gain.value = 12; vib.connect(vibG).connect(src.frequency);
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(.32, t + .05);
    out.gain.setValueAtTime(.32, t + dur * .55);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // 2つのフォルマント（「ア」→「オ」）
    const formants = [[1100, 800], [2300, 1000]];
    for (const [f1, f2] of formants) {
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6;
      bp.frequency.setValueAtTime(f1 * .7, t);
      bp.frequency.linearRampToValueAtTime(f1, t + dur * .3);
      bp.frequency.linearRampToValueAtTime(f2, t + dur);
      src.connect(bp).connect(out);
    }
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3500;
    out.connect(lp).connect(ac.destination);
    src.start(t); vib.start(t); src.stop(t + dur + .02); vib.stop(t + dur + .02);
  } catch {}
}
// ノイズの音データは長さごとに1回だけ作って使い回す
const noiseBufs = {};
function noiseBuf(dur, shape = 'decay') {
  const key = shape + dur;
  if (!noiseBufs[key]) {
    const len = Math.floor(44100 * dur); // 音を鳴らす準備（AudioContext）がなくても作れる
    const buf = new AudioBuffer({ numberOfChannels: 1, length: len, sampleRate: 44100 }), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * (shape === 'hiss' ? Math.min(1, i / (len * .1)) * Math.pow(1 - i / len, 1.5) : Math.pow(1 - i / len, 2));
    }
    noiseBufs[key] = buf;
  }
  return noiseBufs[key];
}
function buildSoundData() {
  try { for (const d of [.35, .25, .15, .3, 1.4]) noiseBuf(d); noiseBuf(.7, 'hiss'); } catch {}
}
function prepareSounds() {
  try { const ac = audio(); if (ac.state === 'suspended') ac.resume(); } catch {}
}
function noiseSfx(dur = .35, cutoff = 1800, vol = .35) {
  try {
    const ac = audio();
    const src = ac.createBufferSource(); src.buffer = noiseBuf(dur);
    const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff;
    const g = ac.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(ac.destination); src.start();
  } catch {}
}

// 仕掛け用の効果音
const sfxSet = {
  vacuum() { noiseSfx(1.4, 500, .25); sfx(110, 1.2, 0, 'sawtooth', .05); },
  hiss() { // シャーッ
    try {
      const ac = audio();
      const src = ac.createBufferSource(); src.buffer = noiseBuf(.7, 'hiss');
      const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 2500;
      const g = ac.createGain(); g.gain.value = .5;
      src.connect(f).connect(g).connect(ac.destination); src.start();
    } catch {}
  },
  bark() { sfx(320, .12, 0, 'sawtooth', .12); sfx(260, .16, .05, 'square', .08); sfx(330, .12, .3, 'sawtooth', .12); sfx(270, .16, .35, 'square', .08); },
  splash() { noiseSfx(.3, 3000, .25); sfx(900, .08, 0, 'sine', .08); sfx(600, .1, .06, 'sine', .06); },
};
const tickCtx = { state, sfx: sfxSet };
// ゲームオーバーの原因（文言は i18n.js）
const HAZARD_MSG = { vacuum: 'vacuum', cat: 'cat', dog: 'dog' };

// ---------- 入力 ----------
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) input.left = true;
  if (['ArrowRight', 'd', 'D'].includes(e.key)) input.right = true;
  if ([' ', 'ArrowUp', 'w', 'W'].includes(e.key)) { input.jumpQueued = true; e.preventDefault(); }
  if (e.key === 'Enter' && ready && !state.running && !state.crashed && !$('title').classList.contains('hidden')) withInterstitial(startGame);
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') togglePause();
});
addEventListener('keyup', (e) => {
  if (['ArrowLeft', 'a', 'A'].includes(e.key)) input.left = false;
  if (['ArrowRight', 'd', 'D'].includes(e.key)) input.right = false;
});
let ptr = null;
renderer.domElement.addEventListener('pointerdown', (e) => { ptr = { x: e.clientX, t: performance.now(), catX: state.x, dragging: false }; });
renderer.domElement.addEventListener('pointermove', (e) => {
  if (!ptr) return;
  const dx = e.clientX - ptr.x;
  if (!ptr.dragging && Math.abs(dx) > 14) ptr.dragging = true;
  if (ptr.dragging) input.dragX = ptr.catX + dx / Math.min(innerWidth, 700) * 14;
});
renderer.domElement.addEventListener('pointerup', () => {
  if (ptr && !ptr.dragging && performance.now() - ptr.t < 400) input.jumpQueued = true;
  ptr = null; input.dragX = null;
});
renderer.domElement.addEventListener('pointercancel', () => { ptr = null; input.dragX = null; });
$('startBtn').onclick = () => { if (ready) withInterstitial(startGame); }; // プレイを始めるたびに全画面広告（アプリのみ）
// 言語の切り替え（15言語から選ぶ）
const langSel = $('langSel');
for (const [code, name] of LANGS) langSel.add(new Option(name, code));
const refreshLang = () => {
  applyStatic();
  langSel.value = lang;
  $('startBtn').textContent = ready ? t().start : t().loading;
  showFarthest();
};
for (const ev of ['pointerdown', 'click']) langSel.addEventListener(ev, (e) => e.stopPropagation());
langSel.onchange = () => { setLang(langSel.value); refreshLang(); };
const muteBtn = $('mute');
const showMute = () => { muteBtn.textContent = isMuted() ? '🔇' : '🔊'; };
showMute();
muteBtn.onclick = (e) => { e.stopPropagation(); toggleMute(); showMute(); };
$('retryBtn').onclick = () => withInterstitial(startGame);

// ---------- 当たり判定 ----------
function hitsBox(o, r) {
  const py = state.y + BALL_R;
  const cx = THREE.MathUtils.clamp(state.x, o.x - o.w / 2, o.x + o.w / 2);
  const cy = THREE.MathUtils.clamp(py, o.y0, o.y0 + o.h);
  const cz = THREE.MathUtils.clamp(state.z, o.z - o.d / 2, o.z + o.d / 2);
  const dx = state.x - cx, dy = py - cy, dz = state.z - cz;
  return dx * dx + dy * dy + dz * dz < r * r;
}

// ---------- こわれる家具 ----------
let debris = [];
const dustMat = new THREE.MeshBasicMaterial({ color: 0xfff3d6, transparent: true, opacity: .9 });
const dustGeo = new THREE.BoxGeometry(.15, .15, .15);
function smash(o, byCat) {
  o.dead = true;
  removeMarker(o);
  o.mesh.updateMatrixWorld(true);
  for (const p of [...o.mesh.children]) {
    scene.attach(p);
    debris.push({
      obj: p,
      v: new THREE.Vector3((p.position.x - o.x) * 4 + rand(-4, 4), rand(4, 11), -state.speed * (byCat ? 1.15 : .6) - rand(0, 8)),
      av: new THREE.Vector3(rand(-6, 6), rand(-6, 6), rand(-6, 6)),
      life: 1.6,
    });
  }
  scene.remove(o.mesh);
  for (let i = 0; i < 10; i++) {
    const d = new THREE.Mesh(dustGeo, dustMat);
    d.position.set(o.x, o.y0 + o.h / 2, o.z);
    scene.add(d);
    debris.push({ obj: d, v: new THREE.Vector3(rand(-5, 5), rand(0, 8), -state.speed - rand(0, 6)), av: new THREE.Vector3(5, 5, 0), life: .6, shared: true });
  }
  noiseSfx();
  // コンボ：COMBO_TIME 秒以内に続けて壊すと倍率アップ（最大×5）
  state.combo = state.comboTimer > 0 ? state.combo + 1 : 1;
  state.comboTimer = COMBO_TIME;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  const mult = Math.min(5, state.combo);
  const pts = 20 * mult;
  state.smash++; state.smashPts += pts;
  state.shake = Math.max(state.shake, .15);
  sfx(700 + mult * 140, .06, .05, 'square', .05);
  popup('+' + pts, new THREE.Vector3(o.x, o.y0 + o.h + .5, o.z));
}
function updateDebris(dt) {
  for (const d of debris) {
    d.life -= dt;
    d.v.y -= GRAVITY * dt;
    d.obj.position.addScaledVector(d.v, dt);
    d.obj.rotation.x += d.av.x * dt; d.obj.rotation.y += d.av.y * dt; d.obj.rotation.z += d.av.z * dt;
    if (d.obj.position.y < 0.1 && d.v.y < 0) { d.obj.position.y = 0.1; d.v.y *= -0.35; d.v.x *= .7; d.v.z *= .7; }
    if (d.life < .3) d.obj.scale.multiplyScalar(0.85);
    if (d.life <= 0) { scene.remove(d.obj); if (!d.shared) disposeTree(d.obj); }
  }
  debris = debris.filter(d => d.life > 0);
}

// ライフは1つ：ぶつかったら一発アウト
function hurt(cause) {
  if (!state.running || window.__catball?.god || state.invincible > 0) return; // god はテスト用。復活直後は無敵
  state.cause = cause || 'bump';
  state.running = false;
  state.crashed = true;
  stopBgm();
  state.shake = 0.5;
  sfx(150, .3, 0, 'sawtooth', .14);
  noiseSfx(.25, 600, .3);
  updateHud();
  if (canRevive()) setTimeout(offerRevive, REVIVE_DELAY * 1000);
  else setTimeout(gameOver, 900);
}

// ---------- メインループ ----------
const clock = new THREE.Clock();
let catMorph = 0;

function update(dt) {
  const part = nextPartition();
  const toDoor = part ? state.z - part.z : Infinity; // 猫用扉までの距離

  if (state.running && !state.paused) {
    state.speed = Math.min(30, state.speed + (12 + state.distance / 45 - state.speed) * Math.min(1, dt * 1.5));
    const prevZ = state.z;
    state.z -= state.speed * dt;
    state.distance += state.speed * dt;
    setBgmTempo(150 + (state.speed - 12) * 2.5); // 速くなるほど曲もアップテンポに

    // 左右移動（すべてプレイヤーが操作）
    let targetVx = ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * 9;
    if (input.dragX !== null) targetVx = THREE.MathUtils.clamp((input.dragX - state.x) * 8, -12, 12);
    if (state.slip > 0) { state.slip -= dt; targetVx = state.vx; } // 濡れた床でつるーっ
    state.vx += (targetVx - state.vx) * Math.min(1, dt * 10);
    state.x += state.vx * dt;
    const lim = PLAY_X - BALL_R;
    if (Math.abs(state.x) > lim) { state.x = Math.sign(state.x) * lim; state.vx *= -0.3; }

    // ジャンプ
    if (input.jumpQueued && state.grounded) {
      state.vy = JUMP_V; state.grounded = false; state.onFloor = false;
      meow();
    }
    input.jumpQueued = false;

    const prevY = state.y;
    state.vy -= GRAVITY * dt;
    state.y += state.vy * dt;

    // 足場
    let support = 0;
    for (const o of obstacles) {
      if (o.kind !== 'platform' || o.dead) continue;
      if (Math.abs(state.x - o.x) < o.w / 2 + 0.15 && Math.abs(state.z - o.z) < o.d / 2 + 0.15 && prevY >= o.h - 0.05) support = Math.max(support, o.h);
    }
    if (state.y <= support) {
      if (!state.grounded) sfx(support > 0 ? 300 : 180, .06, 0, 'sine', .15);
      state.y = support; state.vy = 0; state.grounded = true; state.onFloor = support === 0;
    } else { state.grounded = false; state.onFloor = false; }

    // 家具との衝突
    state.invincible = Math.max(0, state.invincible - dt);
    for (const o of obstacles) {
      if (o.dead || Math.abs(o.z - state.z) > o.d / 2 + 2) continue;
      if (o.kind === 'puddle') {
        if (state.onFloor && !(state.slip > 0) && Math.abs(state.x - o.x) < o.w / 2 && Math.abs(state.z - o.z) < o.d / 2) {
          state.slip = 0.9;
          state.vx = (state.vx >= 0 ? 1 : -1) * (Math.random() < .3 ? -1 : 1) * rand(6, 9);
          sfxSet.splash();
        }
        continue;
      }
      if (o.kind === 'hazard') {
        if (hitsBox(o, BALL_R * (o.graze ?? 0.85))) hurt(HAZARD_MSG[o.gimmick]); // graze：かすったくらいはセーフにする倍率
        if (!state.running) break;
        continue;
      }
      if (o.kind === 'platform') {
        if (state.y >= o.h - 0.05 || !hitsBox(o, BALL_R * 0.8)) continue;
        if (!state.onFloor && state.y + 1.0 > o.h) {
          state.y = o.h; state.vy = 0; state.grounded = true; // よじのぼる
          sfx(300, .06, 0, 'sine', .15);
        } else if (o.full) {
          // 通せんぼ家具：ぶつかってから跳ね上がって乗る
          state.z = o.z + o.d / 2 + BALL_R * .8;
          state.vy = JUMP_V; state.grounded = false; state.onFloor = false;
          hurt();
        } else {
          const side = Math.sign(state.x - o.x) || 1;
          let nx = o.x + side * (o.w / 2 + BALL_R + 0.05);
          if (Math.abs(nx) > lim) nx = o.x - side * (o.w / 2 + BALL_R + 0.05);
          state.x = nx; state.vx = side * 4;
          hurt();
        }
      } else if (state.onFloor) {
        if (hitsBox(o, BALL_R * 0.95)) smash(o, false); // ボールでも壊せる
      } else if (hitsBox(o, BALL_R * 1.25)) {
        smash(o, true);
      }
      if (!state.running) break;
    }
    obstacles = obstacles.filter(o => !o.dead);

    // 仕掛けの動き
    for (const o of obstacles) if (o.tick) o.tick(o, dt, tickCtx);

    // ルンバは左右にうろうろ
    for (const o of obstacles) {
      if (!o.roam) continue;
      o.x += o.roam * dt;
      if (Math.abs(o.x) > PLAY_X - o.w / 2) { o.x = Math.sign(o.x) * (PLAY_X - o.w / 2); o.roam *= -1; }
      o.mesh.position.x = o.x;
      if (o.marker) o.marker.position.x = o.x;
      o.mesh.rotation.y = o.roam > 0 ? -Math.PI / 2 : Math.PI / 2;
    }

    // 猫用扉を通過
    if (part && prevZ + BALL_R > part.z && state.z - BALL_R * .6 <= part.z && !part.checked) {
      // ボールの姿で、フラップの幅におさまっていないと壁にぶつかる
      part.checked = true;
      const inX = Math.abs(state.x - part.fx) < (part.flapW || FLAP_W) / 2 - BALL_R * .55;
      const inY = state.onFloor || state.y < .25;
      if (!inX || !inY) {
        state.z = part.z + BALL_R * .7;
        cat.position.z = state.z;
        hurt(inX ? 'doorTop' : 'doorMiss');
      }
    }
    if (state.running && part && prevZ > part.z && state.z <= part.z) {
      part.passed = true;
      part.av = -6;
      state.room++;
      showBanner(sceneName(part.sceneId));
      sfx(700, .05, 0, 'triangle', .08); noiseSfx(.15, 900, .15);
    }

    // 部屋の再利用（無限スクロール）
    for (const r of rooms) {
      if (r.z - SEG_LEN / 2 > state.z + 12) {
        const minZ = Math.min(...rooms.map(q => q.z));
        placeRoom(r, minZ - SEG_LEN);
      }
    }
    obstacles = obstacles.filter(o => { if (o.z - o.d / 2 > state.z + 15) { removeObstacle(o); return false; } return true; });
    // 先の部屋の組み立てを少しずつ進める。もし近くまで来てもまだなら、その場で仕上げる
    if (jobs.length && jobs[0].room.z > state.z - SEG_LEN * 3) runJobs(Infinity);
    else runJobs(MOBILE ? 4 : 3);
    updateHud();
  }
  updateDebris(dt);
  { const tt = clock.elapsedTime; for (const r of rooms) if (r.group && r.group.userData.anims) for (const f of r.group.userData.anims) f(tt); }
  // コンボの表示と時間切れ
  if (state.comboTimer > 0) {
    state.comboTimer -= dt;
    if (state.comboTimer <= 0) state.combo = 0;
  }
  const comboEl = $('combo');
  if (state.running && state.combo >= 2) {
    $('comboTxt').textContent = tr().combo(state.combo, Math.min(5, state.combo));
    $('comboBar').style.transform = `scaleX(${Math.max(0, state.comboTimer / COMBO_TIME)})`;
    comboEl.classList.add('show');
  } else comboEl.classList.remove('show');
  for (const o of obstacles) {
    if (!o.marker) continue;
    const u = o.marker.userData, tt = clock.elapsedTime * 5 + u.phase;
    u.sp.scale.setScalar(.95 + Math.sin(tt) * .3); u.sp.material.rotation = tt * .1;
    u.sp2.scale.setScalar(Math.max(0, Math.sin(tt * 1.3 + 2)) * .7);
    u.sp.position.y = o.h + .45 + Math.sin(tt * .5) * .08;
  }

  // 猫用扉のフラップと、カメラが近づいたら透ける壁
  for (const r of rooms) {
    const p = r.partition;
    if (!p) continue;
    const near = Math.abs(state.z - p.z) < BALL_R + .3 && Math.abs(state.x - p.fx) < 1.5;
    p.av += (-40 * p.angle - 4 * p.av) * dt;
    p.angle += p.av * dt;
    if (near) { p.angle = Math.max(p.angle, 1.25); p.av = 0; }
    p.pivot.rotation.x = p.angle;
    // ネコがくぐるまでは壁をはっきり見せ、くぐったら一瞬（約0.1秒）で消す。
    // （少しずつ透かすと、半透明の壁が画面全体に白い膜のようにかかるため）
    // カメラが壁を越えたあとも念のため消したままにする
    p.fade = (p.passed || camera.position.z < p.z + .5) ? Math.max(0, (p.fade ?? 1) - dt * 9) : 1;
    const op = p.fade;
    for (const m of p.fadeMats) { m.opacity = (m.userData.baseOpacity ?? 1) * op; m.depthWrite = op > .99; }
    p.group.visible = op > .01;
  }

  // ネコの見た目：床ではボール、それ以外はネコ
  const t = clock.elapsedTime;
  catMorph += ((state.onFloor ? 0 : 1) - catMorph) * Math.min(1, dt * 16);
  ballForm.visible = catMorph < 0.5;
  catForm.visible = catMorph >= 0.5;
  ballForm.scale.setScalar(Math.max(0.01, 1 - catMorph * 0.6));
  const airborne = !state.grounded;
  const cs = Math.max(0.01, 0.5 + catMorph * 0.5);
  catForm.scale.set(cs * (airborne ? 1.2 : 1), cs * (airborne ? .85 : 1), cs * (airborne ? 1.1 : 1));
  cat.position.set(state.x, state.y + BALL_R, state.z);
  if (state.running && state.onFloor) state.roll -= (state.speed * dt) / BALL_R;
  ballSpin.rotation.x = state.roll;
  ballForm.rotation.z = -state.vx * 0.04;
  catForm.rotation.x = airborne ? THREE.MathUtils.clamp(-state.vy * 0.03, -0.4, 0.4) : Math.sin(t * 20) * 0.05;
  catForm.rotation.z = -state.vx * 0.03;
  legs.forEach((l, i) => {
    const front = i % 2 === 0, left = i < 2;
    if (airborne) { l.rotation.x = front ? -1.3 : 1.3; l.rotation.z = left ? -0.8 : 0.8; }  // 大の字
    else { l.rotation.x = Math.sin(t * 22 + (front ? 0 : Math.PI) + (left ? 0 : Math.PI / 2)) * 0.8; l.rotation.z = 0; } // とことこ
  });
  tail.rotation.y = Math.sin(t * 3) * .35;          // しっぽをゆらす
  tail.rotation.x = airborne ? .6 : Math.sin(t * 2) * .1;
  cat.visible = state.invincible === 0 || Math.floor(t * 15) % 2 === 0;

  // 影：真下の足場の高さに置く
  let groundY = 0;
  for (const o of obstacles) if (o.kind === 'platform' && Math.abs(state.x - o.x) < o.w / 2 && Math.abs(state.z - o.z) < o.d / 2 && o.h <= state.y + .01) groundY = Math.max(groundY, o.h);
  blob.position.set(state.x, groundY + 0.02, state.z);
  blob.scale.setScalar(1 / (1 + (state.y - groundY) * 0.3));

  // カメラ（扉の手前では低く寄る）
  state.shake = Math.max(0, state.shake - dt);
  const dip = toDoor > 0 && toDoor < 10 ? 1 - toDoor / 10 : 0;
  const camTarget = new THREE.Vector3(state.x * 0.6, 2.8 + state.y * 0.5 - dip * 1.0, state.z + 5.5 - dip * 1.5);
  camera.position.lerp(camTarget, Math.min(1, dt * 8));
  camera.position.x += (Math.random() - .5) * state.shake * .6;
  camera.position.y += (Math.random() - .5) * state.shake * .6;
  camera.lookAt(state.x * 0.3, 1.2 + state.y * 0.4 - dip * .3, state.z - 6);

  sun.position.set(state.x + 4, 16, state.z + 5);
  sun.target.position.set(state.x, 0, state.z - 4);
}

let simMode = false; // テスト用：true のあいだは画面を更新しない（シミュレーションで時間を自分で進める）
function animate() {
  requestAnimationFrame(animate);
  if (simMode) { clock.getDelta(); return; }
  update(Math.min(clock.getDelta(), 1 / 30));
  renderer.render(scene, camera);
  updateAdBanner();
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- アプリ（Android / iOS）用 ----------
// Capacitor で動いているときだけネイティブの機能を使う。Web 版では Capacitor がないので何もしない
const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const plugin = (name) => (NATIVE && window.Capacitor.Plugins ? window.Capacitor.Plugins[name] : null);
const Ads = window.Ads || { available: false, canReward: false, showing: false, initDone: Promise.resolve(), showInterstitial: async () => {}, showRewarded: async () => 'unavailable', setBanner() {}, showPrivacyOptions: async () => {}, privacyOptionsRequired: false };
if (NATIVE) document.body.classList.add('app');
// 広告を出すあいだは音を止める（ads.js から呼ばれる）
window.GameSound = {
  suspend() { try { if (actx) actx.suspend(); } catch {} },
  resume() { try { if (actx && !state.paused && !document.hidden) actx.resume(); } catch {} },
};
const isShown = (id) => !$(id).classList.contains('hidden');

// 全画面広告：「プレイを始める」「もう一回」「タイトルへ戻る」「ポーズからの再開」のたびに出す（アプリのみ）
let adBusy = false;
async function withInterstitial(next) {
  if (adBusy) return;
  if (Ads.available) {
    adBusy = true;
    await Ads.showInterstitial(3000);
    adBusy = false;
  }
  next();
}

// ---------- ポーズ ----------
function pauseGame() {
  if (!state.running || state.paused) return;
  state.paused = true;
  input.dragX = null; input.left = input.right = false; input.jumpQueued = false;
  $('pause').classList.remove('hidden');
  window.GameSound.suspend();
}
function resumeGame() {
  if (!state.paused) return;
  state.paused = false;
  $('pause').classList.add('hidden');
  clock.getDelta();
  window.GameSound.resume();
}
function togglePause() { if (state.paused) withInterstitial(resumeGame); else pauseGame(); }
function goTitle() {
  withInterstitial(() => {
    closeRevive();
    state.running = false; state.paused = false; state.crashed = false;
    stopBgm();
    window.GameSound.resume();
    $('pause').classList.add('hidden');
    $('over').classList.add('hidden');
    $('hud').classList.add('hidden');
    $('combo').classList.remove('show');
    closeHowto(true);
    $('title').classList.remove('hidden');
    showFarthest();
    if (!worldFresh) {
      Object.assign(state, { x: 0, y: 0, z: 0, vy: 0, vx: 0, distance: 0, grounded: true, onFloor: true, slip: 0 });
      resetWorld();
      worldFresh = true;
    }
  });
}
$('pauseBtn').onclick = (e) => { e.stopPropagation(); togglePause(); };
$('resumeBtn').onclick = () => withInterstitial(resumeGame);
$('pauseTitleBtn').onclick = goTitle;
$('toTitleBtn').onclick = goTitle;
// 別のアプリに切り替えたら、自動でポーズして音を止める
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pauseGame(); window.GameSound.suspend(); }
  else if (!Ads.showing) window.GameSound.resume();
});

// ---------- あそびかた（ページを読み直さずに重ねて表示） ----------
function openHowto() {
  $('howtoFrame').src = `${t().howtoUrl}?embed=1`;
  $('howtoPanel').classList.remove('hidden');
}
function closeHowto(silent) {
  if (!isShown('howtoPanel')) return;
  if (silent) { $('howtoPanel').classList.add('hidden'); return; }
  // 「トップ画面に戻る（あそびかたから）」のたびに全画面広告
  withInterstitial(() => $('howtoPanel').classList.add('hidden'));
}
document.querySelectorAll('a.howto').forEach(a => a.addEventListener('click', (e) => { e.preventDefault(); openHowto(); }));
$('howtoClose').onclick = () => closeHowto(false);
$('howtoPlay').onclick = () => withInterstitial(startGame); // 「プレイを始める（あそびかたから）」

// ---------- Android の戻るボタン ----------
// プレイ中はポーズ（ポーズ中なら再開）、あそびかたなら閉じる、タイトル・結果画面ではアプリを終了
if (plugin('App')) {
  plugin('App').addListener('backButton', () => {
    if (isShown('howtoPanel')) closeHowto(false);
    else if (isShown('title') || isShown('over')) plugin('App').exitApp();
    else if (state.paused) withInterstitial(resumeGame);
    else if (state.running) pauseGame();
  });
}

// ---------- リワード広告：ぶつかったあと、広告を見てその場から続ける（アプリのみ・1ゲーム3回まで） ----------
// ぶつかった様子を見届けられるよう少し待ってから案内を出し、数秒で自動的に閉じて結果画面へ進む
const REVIVE_DELAY = 2.5, REVIVE_WAIT = 6, REVIVE_MAX = 3;
const rv = { active: false, busy: false, timer: 0 };
function canRevive() { return Ads.canReward && (state.revives || 0) < REVIVE_MAX && !simMode; } // シミュレーション中は出さない
function offerRevive() {
  if (state.running) return;
  Object.assign(rv, { active: true, busy: false });
  $('reviveWatch').disabled = false;
  $('reviveWatch').textContent = t().reviveWatch;
  $('reviveMsg').textContent = t().reviveMsg;
  $('reviveNote').textContent = t().reviveNote(REVIVE_MAX - (state.revives || 0));
  let left = REVIVE_WAIT;
  $('reviveSkip').textContent = t().reviveSkip(left);
  $('revive').classList.remove('hidden');
  clearInterval(rv.timer);
  rv.timer = setInterval(() => {
    if (rv.busy) return;
    left--;
    $('reviveSkip').textContent = t().reviveSkip(Math.max(0, left));
    if (left <= 0) skipRevive();
  }, 1000);
}
function closeRevive() { rv.active = false; clearInterval(rv.timer); $('revive').classList.add('hidden'); }
function skipRevive() { if (!rv.active) return; closeRevive(); gameOver(); }
$('reviveSkip').onclick = skipRevive;
$('reviveWatch').onclick = async () => {
  if (!rv.active || rv.busy) return;
  rv.busy = true;
  $('reviveWatch').disabled = true;
  $('reviveWatch').textContent = t().reviveLoading;
  const result = await Ads.showRewarded();
  if (!rv.active) return;
  if (result === 'unavailable') { $('reviveMsg').textContent = t().reviveFail; setTimeout(skipRevive, 1500); return; }
  closeRevive();
  if (result === 'rewarded') revive(); // 最後まで見たときだけ
  else gameOver();
};
// その場から続ける：ぶつかった物を片づけ、少しのあいだ無敵にする
function revive() {
  state.revives = (state.revives || 0) + 1;
  for (const o of obstacles) if (!o.dead && Math.abs(o.z - state.z) < o.d / 2 + 5) { o.dead = true; removeObstacle(o); }
  obstacles = obstacles.filter(o => !o.dead);
  if (state.cause === 'doorMiss' || state.cause === 'doorTop') {
    // 猫用扉でぶつかったときは、扉の手前に戻して扉に合わせる
    const part = nextPartition();
    if (part) { part.checked = false; state.x = part.fx; state.z = part.z + 6; }
  }
  Object.assign(state, { running: true, crashed: false, y: 0, vy: 0, vx: 0, grounded: true, onFloor: true, slip: 0, invincible: 2, speed: Math.max(12, state.speed * .7) });
  input.dragX = null; ptr = null;
  clock.getDelta();
  try { startBgm(audio()); } catch {}
  updateHud();
}

// ---------- バナー広告：タイトル・あそびかた・ポーズ・結果画面だけ（プレイ中は出さない） ----------
function updateAdBanner() {
  Ads.setBanner(!rv.active && (isShown('title') || isShown('over') || isShown('pause') || isShown('howtoPanel')));
}

// タイトル画面の下に、バージョン（アプリ版）・プライバシーポリシー・広告の設定（EU など）を出す
if (window.APP_VERSION && window.APP_VERSION !== 'dev') $('buildInfo').textContent = window.APP_VERSION;
Ads.initDone.then(() => { if (Ads.privacyOptionsRequired) $('adPrivacy').hidden = false; });
$('adPrivacy').addEventListener('click', (e) => { e.preventDefault(); Ads.showPrivacyOptions(); });

// ---------- スタート前の準備 ----------
// 全場面の部屋・家具・仕掛け・ネコ・目印を一度だけ裏で描き、シェーダーの準備と画像の転送を先に済ませる。
// （プレイ中に初めて見る物が出たときの一瞬の停止を防ぐ）
let ready = false;
async function warmUp() {
  const btn = $('startBtn');
  btn.disabled = true; btn.textContent = t().loading;
  const bgmReady = prepareBgm(); // BGM の音声データ作りを並行して進める
  buildSoundData();              // 効果音の音声データも先に作る
  await new Promise(r => setTimeout(r, 50));
  const temp = new THREE.Group();
  SCENES.forEach((sc, i) => {
    // 壁ぎわ家具の見本を先に作っておく（ゲーム中はコピーするだけ）
    for (const make of sc.wallItems) for (let k = 0; k < 3; k++) wallItemFrom(make);
    const prev = SCENES[(i + SCENES.length - 1) % SCENES.length];
    temp.add(buildRoom({ scene: sc, segIdx: 0, isStart: true, isEnd: false, prevScene: prev }, 0).group);
    if (sc.id === 'genkan') temp.add(buildRoom({ scene: sc, segIdx: 1, isStart: false, isEnd: true, prevScene: sc }, 0).group);
    for (const list of [sc.obstacles, sc.platforms, sc.smalls, sc.barriers || [], sc.gimmicks || []]) {
      for (const make of list) temp.add(make(4).mesh);
    }
  });
  const mk = { x: 0, y0: 0, z: 0, w: 1, h: 1, d: 1 };
  addMarker(mk);
  const dust = new THREE.Mesh(dustGeo, dustMat); temp.add(dust);
  ballForm.visible = catForm.visible = true;
  scene.add(temp);
  scene.traverse(o => { o.userData.fc = o.frustumCulled; o.frustumCulled = false; });
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch {}
  // 1ピクセルだけ描いて、画像の転送も済ませる（画面には出ない）
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, 1, 1);
  renderer.render(scene, camera);
  renderer.setScissorTest(false);
  scene.traverse(o => { if (o.userData.fc !== undefined) { o.frustumCulled = o.userData.fc; delete o.userData.fc; } });
  scene.remove(temp);
  temp.remove(dust); // 破片の形は使い回すので捨てない
  disposeTree(temp);
  removeMarker(mk);
  await bgmReady;
  ready = true;
  btn.disabled = false; btn.textContent = t().start;
}

refreshLang();
resetWorld();
worldFresh = true;
camera.position.set(0, 2.8, 5.5);
animate();
warmUp();

// テスト用フック
window.__catball = {
  state, input, startGame, obstacles: () => obstacles, rooms: () => rooms, fresh: () => worldFresh,
  // シミュレーション用：描画を止めて、dt 秒ずつゲームを進める
  sim(on) { simMode = on; },
  step(dt) { update(dt); },
  drawCalls() { renderer.render(scene, camera); return renderer.info.render.calls; }, // 計測用
};
