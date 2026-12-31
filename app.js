import { allItems, buildSwap, markSwap, SWAP_NEW, SWAP_FIRM, swapUnlocked, levelStatus, makeTest, gradeTest, makeCheck, gradeCheck, LEVELS, TEST_SIZE, TEST_PASS, newItems, activeItems, maxLevel, pressAt, waitAt, zhOnlyCount, buildPlan, assemble, markDone, markHard, markWeak, pictureQuestion, QUIZ_MIN, localDay } from './session.js';
import { track, compare } from './pitch.js';

const $ = (s, r = document) => r.querySelector(s);
const view = $('#view');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'teumeo.v1';
const S = Object.assign({ items: {}, days: {}, set: {} }, JSON.parse(localStorage.getItem(KEY) || '{}'));
S.set = Object.assign({ minutes: 10, fresh: 3, pause: 1, letters: false, mode: 'auto', gate: 1, length: 'auto' }, S.set);
if (!S.set.pace) { S.set.pace = 1; S.set.fresh = 3; }   // 천천히 다지는 방식으로 바꾸며 한 번만 조정
if (![0, 10, 20, 30].includes(S.set.minutes)) S.set.minutes = 10;
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
const url = n => `audio/${n}.mp3`;
let preview = false, data, tab = 'listen', open = null, openLesson = 0, extra = 0, swapOpen = null;

/* ---------- 성조 곡선 ---------- */
const SHAPE = { 1: 'M12 14 H48', 2: 'M12 42 Q32 38 48 14', 3: 'M12 40 Q28 66 48 46', 4: 'M12 12 Q30 20 48 56' };
function contour(tones, labels = []) {
  const w = Math.max(tones.length, 4) * 60, off = (w - tones.length * 60) / 2;
  const names = { 0: '가볍게', 1: '높고 평평하게', 2: '올리며', 3: '낮게', 4: '뚝 떨어뜨리며' };
  return `<svg class="contour" viewBox="0 0 ${w} ${labels.length ? 90 : 68}" role="img" aria-label="성조: ${tones.map(t => names[t]).join(', ')}">
    <line x1="0" x2="${w}" y1="34" y2="34"/>${tones.map((t, i) => `<g transform="translate(${off + i * 60} 0)">
    ${t ? `<path class="base" d="${SHAPE[t]}"/><path class="lit" pathLength="1" d="${SHAPE[t]}"/>` : '<circle class="base" cx="30" cy="34" r="5"/><circle class="lit" cx="30" cy="34" r="5"/>'}${labels[i] ? `<text x="30" y="84">${esc(labels[i])}</text>` : ''}</g>`).join('')}</svg>`;
}

// 소리 진행(0~1)에 맞춰 곡선을 차례로 그린다. 글자 길이는 고르게 나눈 근사값. null이면 전체 표시
function drawTone(svg, frac) {
  if (!svg) return;
  const lit = svg.querySelectorAll('.lit');
  svg.classList.toggle('live', frac !== null);
  lit.forEach((e, i) => {
    const f = frac === null ? 1 : Math.max(0, Math.min(1, frac * lit.length - i));
    e.style.opacity = f ? 1 : 0; if (e.tagName === 'path') e.style.strokeDashoffset = 1 - f;
  });
}
const scene = i => `<div class="scene" aria-hidden="true">${i.scene.map(([c, m], n) => `<span class="${m ? 'm-' + m : ''}" style="animation-delay:${n * .3}s">${esc(c)}</span>`).join('')}</div>`;

/* ---------- 짧은 소리 하나 재생 ---------- */
const one = new Audio();
let toneSvg = null;
function playClip(n, svg = null) { mine.pause(); drawTone(toneSvg, null); toneSvg = svg; player.pause(); one.src = url(n); one.play().catch(() => {}); }

/* ---------- 내 소리 녹음과 높낮이 비교 (기기 안에서만 처리, 저장하지 않음) ---------- */
let rec = null;   // { id, phase: 'on' | 'busy' | 'done' | 'err', msg, url, res, stop }
const mine = new Audio();
const decode = async buf => { const b = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(buf); return b.getChannelData(0); };
const voiceBase = () => { const v = [...(S.voice || [])].sort((a, b) => a - b); return v.length >= 5 ? v[v.length >> 1] : null; };
function recReset() { if (rec?.stop) rec.stop(true); if (rec?.url) URL.revokeObjectURL(rec.url); mine.pause(); rec = null; }
function recShow() {
  document.querySelectorAll('[data-rec]').forEach(e => { e.innerHTML = recHtml(data.items.find(i => i.id === e.dataset.rec)); });
}
function curves(r, labels) {
  const W = 320, y = v => Math.max(6, Math.min(114, 60 - v * 5.5)), x = i => 6 + i / (r.n - 1) * (W - 12);
  const line = a => { let d = '', pen = false; a.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; }); return d; };
  return `<svg class="curves" viewBox="0 0 ${W} 142" role="img" aria-label="원음과 내 소리의 높낮이 곡선">${r.cut.slice(1, -1).map(c => `<line x1="${x(c)}" x2="${x(c)}" y1="4" y2="116"/>`).join('')}
    <path class="theirs" d="${line(r.ref)}"/><path class="mine" d="${line(r.me)}"/>${labels.map((l, k) => `<text x="${x((r.cut[k] + r.cut[k + 1]) / 2)}" y="136">${esc(l)}</text>`).join('')}</svg>`;
}
function recHtml(i) {
  const r = rec?.id === i.id ? rec : null, btn = t => `<button data-recgo="${i.id}">🎤 ${t}</button>`;
  if (!r) return btn('내 소리 비교하기');
  if (r.phase === 'on') return `<button class="main live" data-recstop>듣고 있어요. 지금 말하세요</button><p class="mute">말을 멈추면 저절로 끝나요.</p>`;
  if (r.phase === 'busy') return '<p class="mute">비교하고 있어요</p>';
  const play = r.url ? '<button data-recplay="mine">내 소리</button>' : '';
  if (r.phase === 'err') return `<p class="msg bad">${r.msg}</p><div class="btns">${btn('다시 말하기')}${play}</div>`;
  const names = S.set.letters ? i.py : i.hint, fix = r.res.syl.map((s, k) => [s, names[k]]).filter(([s]) => s.state === 'fix'), near = r.res.syl.map((s, k) => s.state === 'near' ? names[k] : null).filter(Boolean), ok = r.res.syl.some(s => s.state === 'ok');
  return `${curves(r.res, names)}<p class="mute legend"><i class="a"></i>원음 <i class="b"></i>내 소리</p>
    ${fix.length ? fix.map(([s, n]) => `<p><b>${esc(n)}</b> ${s.tip}</p>`).join('') + (near.length ? `<p class="mute"><b>${esc(near.join(', '))}</b> 곡선도 비교해 보세요</p>` : '') : `<p><b>${near.length ? `거의 비슷해요. ‘${esc(near.join(', '))}’ 소리를 비교해 보세요.` : ok ? '높낮이가 원음과 비슷해요!' : '이번 소리는 판단하기 어려워요. 곡선과 소리로 비교해 보세요.'}</b></p>`}
    <div class="btns"><button data-recplay="both">번갈아 듣기</button>${play}${btn('다시 말하기')}</div>`;
}
async function recGo(id) {
  recReset(); player.pause(); unhold(); one.pause();
  const me = rec = { id, phase: 'busy' }, item = data.items.find(i => i.id === id);
  const fail = msg => { if (rec !== me) return; me.phase = 'err'; me.msg = msg; recShow(); };
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return fail('이 브라우저에서는 녹음할 수 없어요. 크롬에서 열어 주세요.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } }); }
  catch (e) { return fail(e.name === 'NotAllowedError' ? '마이크를 쓸 수 없어요. 크롬의 사이트 설정에서 마이크를 허용해 주세요.' : '마이크를 찾지 못했어요.'); }
  const close = () => stream.getTracks().forEach(t => t.stop());   // 바로 닫아야 블루투스 음질이 돌아온다
  if (rec !== me) return close();
  const ctx = new AudioContext(), an = ctx.createAnalyser(), buf = new Float32Array(an.fftSize = 1024), mr = new MediaRecorder(stream), parts = [];
  ctx.createMediaStreamSource(stream).connect(an);
  mr.ondataavailable = e => parts.push(e.data);
  const t0 = performance.now(); let floor = null, heardAt = 0, loudAt = 0, dropped = false;
  const max = 2500 + data.dur[item.s] * 1000 + 2000;
  const timer = setInterval(() => {
    an.getFloatTimeDomainData(buf); const v = Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length), t = performance.now();
    if (t - t0 < 250) { floor = floor === null ? v : Math.min(floor, v); return; }
    if (v > Math.max(floor * 3, .012)) { heardAt ||= t; loudAt = t; }
    if ((heardAt && t - loudAt > 900) || (!heardAt && t - t0 > 5000) || t - t0 > max + 3000) me.stop();
  }, 50);
  me.stop = drop => { dropped = !!drop; clearInterval(timer); me.stop = null; if (mr.state !== 'inactive') mr.stop(); };
  mr.onstop = async () => {
    close(); ctx.close();
    if (dropped || rec !== me) return;
    me.phase = 'busy'; recShow();
    try {
      const blob = new Blob(parts, { type: mr.mimeType }); me.url = URL.createObjectURL(blob);
      const [u, r] = await Promise.all([blob.arrayBuffer().then(decode), fetch(url(item.f)).then(x => x.arrayBuffer()).then(decode)]);
      const tu = track(u, 16000), tr = track(r, 16000);
      if (rec !== me) return;
      const res = tu && compare(tr, tu, item.tones, voiceBase());
      if (!res) return fail('목소리가 잘 안 들렸어요. 조금 더 크게 말해 보세요.');
      S.voice = [...(S.voice || []), Math.round(tu.hz)].slice(-30); save();
      me.res = res; me.phase = 'done';
      if (exam && !exam.over && exam.qs[exam.n].item.id === id && !exam.shown) { exam.shown = true; render(); } else recShow();
      recPlay('both');
    } catch { fail('녹음을 분석하지 못했어요. 다시 말해 보세요.'); }
  };
  mr.start(); me.phase = 'on'; recShow();
}
function recPlay(what) {
  if (!rec?.url) return;
  const r = rec, item = data.items.find(i => i.id === r.id);
  const my = () => { if (rec !== r) return; one.pause(); mine.src = r.url; mine.play().catch(() => {}); };
  mine.pause();
  if (what === 'mine') return my();
  playClip(item.f); one.addEventListener('ended', my, { once: true });
}

/* ---------- 이어폰 세션 ---------- */
const player = new Audio();
let plan = null, cur = 0, lastT = 0, blobUrl = null, loading = false, error = '', finished = false;
const today = () => S.days[localDay()] ??= { sec: 0, fresh: 0 };
const freshLeft = () => Math.max(0, S.set.fresh + extra - today().fresh);

// 듣던 자리 기억: 안드로이드가 쉬는 앱을 정리해도 다시 열면 멈춘 문장부터 이어진다 (그날 안에서만)
const PLAN = 'teumeo.plan', AT = 'teumeo.at';
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const savePlan = () => { put(PLAN, { day: localDay(), endless, lessonNow, heard: [...heard], heardN, total: plan.total, segs: plan.segs.map(x => ({ ...x, item: x.item?.id || null })) }); saveAt(); };
const saveAt = () => { if (plan) put(AT, cur); };
const forget = () => { localStorage.removeItem(PLAN); localStorage.removeItem(AT); };
async function restore() {
  try {
    const p = JSON.parse(localStorage.getItem(PLAN)), at = JSON.parse(localStorage.getItem(AT)) || 0;
    if (!p || p.day !== localDay() || !p.segs[at]) return forget();
    const segs = p.segs.map(x => ({ ...x, item: x.item && allItems(data).find(i => i.id === x.item) }));
    if (segs.some(x => x.item === undefined)) return forget();
    loading = true; render();
    const b = await audioFor({ segs, total: p.total });
    ({ endless, lessonNow, heardN } = p); heard = new Map(p.heard);
    load(b); jump(at); resumed = true;
  } catch { plan = null; forget(); }
  loading = false;
}

// 멈춘 동안에도 앱이 살아 있도록 들리지 않을 만큼 작은 소리를 튼다. 완전한 무음은 '소리 없음'으로 보고 앱을 재울 수 있다.
const HOLD_MIN = 60, hold = new Audio(); hold.loop = true;
let holding = false, holdTimer = 0, resumed = false;
function holdUrl() {
  const rate = 8000, n = rate * 10, v = new DataView(new ArrayBuffer(44 + n * 2));
  [[0, 'RIFF'], [8, 'WAVEfmt '], [36, 'data']].forEach(([o, t]) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))));
  v.setUint32(4, 36 + n * 2, true); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(40 * Math.sin(2 * Math.PI * 60 * i / rate)), true);   // 60Hz, 약 -61dB
  return URL.createObjectURL(new Blob([v], { type: 'audio/wav' }));
}
function rest() {                      // 사용자가 직접 멈췄을 때만. 전화 등으로 멈추면 소리를 양보한다
  holding = true; player.pause();
  if (!hold.src) hold.src = holdUrl();
  hold.play().catch(unhold);
  clearTimeout(holdTimer); holdTimer = setTimeout(unhold, HOLD_MIN * 60e3);
  mediaState();
}
function unhold() { clearTimeout(holdTimer); holding = false; hold.pause(); mediaState(); }
function mediaState() {
  if (!plan || !('mediaSession' in navigator)) return;
  navigator.mediaSession.playbackState = player.paused && !holding ? 'paused' : 'playing';
  showMeta();
}

// 한 묶음의 계획과 오디오를 만든다. '계속'(minutes 0)은 10분 묶음을 끊임없이 잇는다.
let endless = false, lessonNow = null, heard = new Map(), heardN = 0, upNext = null;
const swapNo = l => typeof l !== 'string' ? null : l === 'swapmix' ? 'mix' : +l.slice(4);   // 'swap0' → 0
async function prepare(progress, first) {
  const day = localDay(), left = Math.max(0, S.set.fresh + extra - (progress.days[day]?.fresh || 0));
  const sw = swapNo(lessonNow);
  if (sw !== null) return audioFor(buildSwap(data, progress, sw, { day, minutes: S.set.minutes || 10, pauseScale: S.set.pause, gate: !!S.set.gate, chain: endless, first, heard }));
  const p = buildPlan(data, progress, { day, minutes: endless ? 10 : lessonNow === null ? S.set.minutes : 15,
    newLimit: lessonNow === null ? left : Infinity, pauseScale: S.set.pause, lesson: lessonNow, mode: S.set.mode, gate: !!S.set.gate,
    length: S.set.length, chain: endless, first, heard });
  return audioFor(p);
}
async function audioFor(p) {
  const names = [...new Set(p.segs.flatMap(s => s.parts).filter(x => typeof x === 'string'))];
  const get = async n => { const r = await fetch(url(n)); if (!r.ok) throw Error(n); return new Uint8Array(await r.arrayBuffer()); };
  const clips = new Map(await Promise.all(names.map(async n => [n, await get(n)])));
  return { plan: p, blob: new Blob(assemble(p, clips, await get('silence')), { type: 'audio/mpeg' }) };
}
function load(b) {
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = URL.createObjectURL(b.blob); plan = b.plan; cur = 0; lastT = 0; reps = 0; weak = false; upNext = null;
  player.src = blobUrl; savePlan();
}
// 묶음이 끝나기 전에 다음 묶음을 미리 만든다: 남은 부분을 다 들었다고 보고 계획한다
function prepareNext() {
  const ahead = structuredClone({ items: S.items, days: S.days, passed: S.passed, swap: S.swap });
  for (const s of plan.segs.slice(cur)) if (s.item) { if (isSwap(s.item)) markSwap(ahead, s.item.id, localDay()); else markDone(ahead, s.item.id, localDay()); heard.set(s.item.id, ++heardN); }
  upNext = prepare(ahead, false); upNext.catch(() => {});
}
async function start(lesson = null) {
  if (loading) return;
  loading = true; preview = false; swapOpen = null; exam = null; recReset(); error = ''; finished = false; resumed = false; one.pause(); player.pause(); unhold(); tab = 'listen'; render();
  endless = !S.set.minutes; lessonNow = lesson; heard = new Map(); heardN = 0;
  try {
    load(await prepare(S, true)); loading = false;
    render(); scrollTo(0, 0);
    await player.play();
  } catch (e) {
    loading = false;
    if (e.name === 'NotAllowedError') error = '재생 버튼을 한 번 더 눌러 주세요.';
    else if (e.name !== 'AbortError') { plan = null; error = '소리를 불러오지 못했어요. 인터넷 연결을 확인하고 다시 시작해 주세요.'; }
    render();
  }
}
async function finish() {
  while (cur < plan.segs.length) done(cur++);
  save();
  if (!endless) { plan = null; forget(); finished = true; return render(); }
  const ended = plan;
  try {
    if (!upNext) { cur = plan.segs.length; prepareNext(); }
    const b = await upNext;
    if (plan !== ended) return;              // 기다리는 사이 그만 듣기를 누름
    load(b); showSeg(); await player.play();
  } catch (e) {
    if (plan === ended && e.name !== 'AbortError') { plan = null; error = '다음 소리를 준비하지 못했어요. 다시 시작해 주세요.'; }
    render();
  }
}
const segAt = t => { let i = plan.segs.findIndex(s => t < s.end); return i < 0 ? plan.segs.length - 1 : i; };
const isSwap = i => i.swap !== undefined;
let reps = 0, weak = false;   // 지금 문장을 반복한 횟수, 끝내 누르지 않았는지
function done(i) {
  const s = plan.segs[i]; if (!s.item) return;
  if (isSwap(s.item)) markSwap(S, s.item.id, localDay(), { weak }); else markDone(S, s.item.id, localDay());
  heard.set(s.item.id, ++heardN);
  if (weak && !isSwap(s.item)) markWeak(S, s.item.id, localDay());
  weak = false; reps = 0;
}
const seek = t => { player.currentTime = t + .005; lastT = t; };
// 말할 틈에 누르면 진행하고 true, 아니면 false
function press() {
  if (!plan || player.paused) return false;
  const to = pressAt(plan.segs[cur], player.currentTime, reps);
  if (to === null) return false;
  reps = 0; seek(to); return true;
}

function tick() {
  if (!plan || player.seeking) return;
  const t = player.currentTime, d = t - lastT;
  if (d > 0 && d < 5) today().sec += d;
  lastT = t;
  const w = waitAt(plan.segs[cur], t, reps);
  if (w) { if (w.repeat) reps++; else { reps = 0; weak = true; } seek(w.to); return; }
  const i = segAt(t);
  if (i > cur) { while (cur < i) done(cur++); save(); saveAt(); showSeg(); }
  if (endless && !upNext && cur >= plan.segs.length - 4) prepareNext();
  const min = $('#mins'); if (min) min.textContent = `계속 듣는 중 · 오늘 ${Math.floor(today().sec / 60)}분`;
  const bar = $('.bar i'); if (bar) bar.style.width = `${t / plan.total * 100}%`;
}
function jump(i) {
  cur = Math.max(0, Math.min(i, plan.segs.length - 1));
  reps = 0; weak = false; lastT = plan.segs[cur].start; player.currentTime = lastT + .01; saveAt(); showSeg();
}
function next() {
  if (!plan) return;
  if (cur >= plan.segs.length - 1) { player.currentTime = player.duration; return; }   // 끝으로 보내 ended에서 마무리
  done(cur); save(); jump(cur + 1);
}
function again() {
  if (!plan) return;
  const s = plan.segs[cur]; if (s.item) { done(cur); if (isSwap(s.item)) markSwap(S, s.item.id, localDay(), { hard: true }); else markHard(S, s.item.id, localDay()); save(); }
  jump(cur); player.play();
}
const toggle = () => player.paused ? player.play() : rest();

player.addEventListener('timeupdate', tick);
player.addEventListener('ended', () => { if (plan) finish(); });
for (const e of ['play', 'pause']) player.addEventListener(e, () => {
  if (!player.paused) { resumed = false; $('#resumed')?.remove(); unhold(); } else mediaState();
  save(); const b = $('#toggle'); if (b) { b.textContent = player.paused ? '재생' : '일시정지'; b.classList.toggle('main', player.paused || !S.set.gate); }
  const said = $('#said'); if (said && player.paused) said.disabled = true;
});
if ('mediaSession' in navigator) for (const [a, f] of Object.entries({
  play: () => press() || player.play(), pause: () => press() || toggle(), nexttrack: () => press() || (player.paused ? player.play() : next()), previoustrack: again }))
  navigator.mediaSession.setActionHandler(a, f);

/* ---------- 소리에 맞춘 움직임 (화면이 켜져 있을 때만) ---------- */
function partAt() {
  const s = plan.segs[cur]; let t = s.start, prev = null;
  for (const p of s.parts) {
    const len = typeof p === 'string' ? data.dur[p] : p.sil * .024;
    if (player.currentTime < t + len) return { s, p, prev, frac: (player.currentTime - t) / len, len };
    t += len; prev = p;
  }
  return { s, p: null, prev, frac: 1, len: 0 };
}
function turnText({ s, p, prev, len }) {
  if (!s.item || !p) return '';
  const i = s.item, zh = [i.f, i.s, i.m, ...i.chunks.map(c => c.c), ...i.steps.map(c => c.c), i.word?.c];
  if (typeof p === 'string') return p === i.q.m ? '👂 상대가 말해요' : zh.includes(p) ? '👂 들어 보세요' : '';
  if (prev === 'chime') return s.kind === 'swapAsk' ? '🎤 얼마인지 중국어로 물어보세요' : '🎤 중국어로 말해 보세요';
  if (p.gate) return reps ? `🎤 다시 두 번 말하고 누르세요 (반복 ${reps})` : '🎤 두 번 말하고 누르세요';
  if (len < 1 || !zh.includes(prev)) return '';
  return (s.kind === 'listen' || s.kind === 'swapAsk') && prev === i.m ? '💭 무슨 뜻일까요?' : '🎤 따라 해 보세요';
}
let raf = 0;
function animate() {
  raf = 0;
  if (!one.paused && toneSvg) drawTone(toneSvg, one.duration ? one.currentTime / one.duration : 0);
  if (plan && !player.paused && $('#now')) {
    const a = partAt(), i = a.s.item, el = $('#turn'), text = turnText(a);
    if (i) drawTone($('#now .contour'), [i.f, i.s, i.m].includes(a.p) ? a.frac : null);
    if (el.textContent !== text) { el.textContent = text; el.classList.toggle('speak', text.startsWith('🎤')); }
    const said = $('#said'); if (said) said.disabled = pressAt(a.s, player.currentTime, reps) === null;
  }
  if (!one.paused || !player.paused) raf = requestAnimationFrame(animate);
}
for (const a of [one, player]) a.addEventListener('play', () => { raf ||= requestAnimationFrame(animate); });
for (const e of ['ended', 'pause']) one.addEventListener(e, () => drawTone(toneSvg, null));

const KIND = { learn: '새 표현', relearn: '다시 익히기', recall: '떠올려 말하기', listen: '듣고 뜻 맞히기', dialog: '대화하기', echo: '따라 말하기', cue: '준비', frame: '바꿔 말하기', swapNew: '새 낱말', swapWord: '낱말 바꿔 말하기', swapAsk: '값 묻고 알아듣기' };
function showMeta() {
  const s = plan?.segs[cur]; if (!s || !('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: holding ? '잠시 멈춤' : !s.item ? '중국어' : s.help ? s.item.ko : '중국어 먼저 듣고 말하기', artist: holding ? '한 번 누르면 이어져요' : KIND[s.kind], album: '중국어', artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }] });
}
function showSeg() {
  const s = plan?.segs[cur]; if (!s) return;
  showMeta();
  const el = $('#now'); if (!el) return;
  el.innerHTML = `<p class="mute">${KIND[s.kind]}</p>${s.item ? scene(s.item) : ''}<div class="ko">${s.item && !s.help ? '<button id="reveal">뜻 보기</button>' : s.item ? talk(s) : esc(s.text || '이어폰을 끼고 편하게 들으세요')}</div>${s.item ? contour(s.item.tones, S.set.letters ? s.item.py : s.item.hint) : ''}`;
}

const talk = s => (s.kind === 'dialog' ? `<p class="mute">상대: ${esc(s.item.q.ko)}</p>` : '') + esc(s.item.ko);

/* ---------- 화면 ---------- */
const seg = (key, opts) => `<div class="seg">${opts.map(([v, l]) => `<button data-set="${key}" data-v="${v}" aria-pressed="${S.set[key] === v}">${l}</button>`).join('')}</div>`;
function listenView() {
  if (loading) return '<h1>소리를 준비하고 있어요</h1>';
  if (plan) return `<div class="stage"><div id="now"></div><p id="turn"></p>${endless ? '<p class="mute" id="mins">계속 듣는 중</p>' : '<div class="bar"><i></i></div>'}</div>
    ${S.set.gate ? '<button id="said" class="main" disabled>말했어요</button><p></p>' : ''}
    ${resumed ? '<p class="msg" id="resumed">듣던 문장부터 이어져요. 재생을 누르세요.</p>' : ''}<div class="controls"><button id="again">다시<small>어려워요</small></button><button id="toggle" class="${S.set.gate && !player.paused ? '' : 'main'}">${player.paused ? '재생' : '일시정지'}</button><button id="next">다음<small>알아요</small></button></div>
    ${error ? `<p class="msg bad">${error}</p>` : ''}
    <h2>이어폰 버튼</h2><p class="mute">${S.set.gate ? '<b>말할 틈에 한 번</b> 누르면 진행하고, 누르지 않으면 방금 들은 중국어를 다시 들려줘요. 대화에서는 상대 말부터 다시 나와요. 다른 때 한 번 누르면 멈춰요.' : '한 번 누르면 재생하거나 멈춰요.'} 두 번 누르면 다음으로 넘어가고, 세 번 누르면 다시 듣고 내일 복습에 넣어요. 이어폰에 따라 다를 수 있어요.</p>
    <button id="stop">그만 듣기</button>`;
  if (preview) return previewView();
  if (swapOpen !== null) return swapView(swapOpen);
  const day = localDay(), known = Object.values(S.items), active = activeItems(data, S, S.set.length), due = active.filter(i => S.items[i.id].due <= day).length, resting = known.length - active.length, fresh = newItems(data, S, S.set.length).length;
  const left = Math.min(freshLeft(), fresh);
  return `<h1>${finished ? '잘하셨어요. 한 번 더 들을까요?' : '귀로 듣고, 입으로 말해요'}</h1>
    <p class="mute">한국어를 듣고 종소리가 나면 중국어로 말해 보세요. 곧 정답이 나와요. 화면은 꺼도 돼요.</p>
    <div class="stats"><div><b>${Math.floor(today().sec / 60)}분</b><span class="mute">오늘 들은 시간</span></div><div><b>${due}</b><span class="mute">복습할 표현</span></div><div><b>${known.length}/${data.items.length}</b><span class="mute">배운 표현</span></div><div><b>${zhOnlyCount(S)}</b><span class="mute">중국어 먼저</span></div></div>
    <button class="main" id="start">${left ? `새 표현 ${left}개와 함께 시작` : '복습 시작'}</button>
    ${error ? `<p class="msg bad">${error}</p>` : ''}
    ${!left && fresh ? `<p></p><button id="more">오늘 새 표현 ${Math.min(3, fresh)}개 더 배우기</button>` : ''}
    ${left ? '<p></p><button id="look">새 표현을 화면으로 먼저 보기</button>' : ''}
    ${S.set.length === 'auto' ? levelCard() : ''}
    ${swapCard()}
    <h2>듣는 시간</h2>${seg('minutes', [[10, '10분'], [20, '20분'], [30, '30분'], [0, '계속']])}
    ${S.set.minutes ? '' : `<p class="mute">그만 듣기를 누를 때까지 이어져요. 누르지 않아도 멈추지 않아요.</p>`}
    <h2>문장 길이</h2>${seg('length', [['auto', '레벨대로'], [3, '짧게만'], [0, '모두']])}
    <p class="mute">새 표현은 <b>${levelText()}</b> 나와요. ${LENGTH[S.set.length]}${resting ? ` 쉬는 문장 ${resting}개.` : ''}</p>
    <h2>하루 새 표현</h2>${seg('fresh', [[2, '2개'], [3, '3개'], [5, '5개']])}
    <h2>넘어가는 방법</h2>${seg('gate', [[1, '말하고 누르기'], [0, '자동으로']])}
    <p class="mute">${S.set.gate ? '중국어를 두 번 따라 말하고 이어폰이나 화면을 누르면 넘어가요. 누르지 않으면 5번까지 다시 들려주고, 그래도 누르지 않으면 내일 복습에 넣어요.' : '누르지 않아도 계속 이어져요. 손을 쓰기 어려울 때 좋아요.'}</p>
    <h2>말할 시간</h2>${seg('pause', [[.75, '짧게'], [1, '보통'], [1.5, '길게']])}
    <h2>한국어 도움</h2>${seg('mode', [['auto', '점점 줄이기'], ['ko', '항상'], ['zh', '중국어만']])}
    <p class="mute">${MODE[S.set.mode]}</p>
    <p class="mute" id="offline"></p>`;
}
const MODE = { auto: '한 달쯤 복습해 익숙해진 표현부터 중국어를 먼저 듣고, 뜻은 맨 끝에 한국어로 확인해요. 어려워서 다시 들으면 한국어를 먼저 들려줘요.',
  ko: '모든 연습에서 한국어 뜻을 들려줘요.', zh: '한국어가 전혀 나오지 않아요. 새 표현은 화면으로 뜻을 먼저 보고 들으세요.' };
const upcoming = () => newItems(data, S, S.set.length).slice(0, freshLeft());
const LENGTH = { auto: '여섯 문장씩 배우고 확인하며 천천히 길어져요. 먼저 배운 긴 문장은 그 레벨이 될 때까지 쉬어요.', 3: '세 글자 이하만 확인 없이 이어서 나와요.', 0: '길이에 상관없이 과 순서대로 나와요.' };
const LEVEL = [['첫소리', '한두 글자로 인사하고 네, 아니요를 말해요'], ['첫마디', '세 글자로 부탁하고 묻고 값을 알아들어요'],
  ['여행 회화', '네다섯 글자로 주문하고 길을 묻고 택시를 타요'], ['짧은 대화', '여섯 글자 이상으로 내 소개와 약속을 말해요']];
const swapKnown = s => s.items.filter(i => S.swap?.[i.id]).length;
const swapCard = () => `<h2>바꿔 말하기</h2><p class="mute">문장 하나에서 낱말만 바꿔 여러 말을 해요.${(S.passed || 0) < LEVELS[0] ? ' 레벨 1부터 권하지만 지금 맛보기로 해도 괜찮아요.' : ''}</p>
  ${swapUnlocked(data, S, 'mix') ? '<button class="row" data-swapstart="mix"><span>🔀 <b>섞어 말하기</b></span><span class="mute">배운 문장 모두</span></button>' : '<p class="mute">🔒 섞어 말하기는 두 가지 문장에서 낱말을 3개씩 배우면 열려요.</p>'}
  ${data.swaps.map((s, n) => `<button class="row" data-swap="${n}"><span>${swapUnlocked(data, S, n) ? '' : '🔒 '}${esc(s.title)}</span><span class="mute">낱말 ${swapKnown(s)}/${s.items.length}</span></button>`).join('')}`;
function swapView(n) {
  const s = data.swaps[n];
  return `<h1>${esc(s.title)}</h1><p class="mute">${esc(s.note)}. 눌러서 먼저 들어 본 다음 귀로 연습하세요. 새 낱말은 하루에 ${SWAP_NEW}개씩 나와요.</p>
    ${s.items.map(i => `<button class="row" data-clip="${i.f}"><span>${S.swap?.[i.id] ? '✅ ' : ''}${esc(i.ko)}<br><span class="mute">${esc((S.set.letters ? i.py : i.hint).join(' '))}</span></span><span class="mini" aria-hidden="true">${i.scene.map(x => esc(x[0])).join('')}</span></button>`).join('')}
    <p></p>${swapUnlocked(data, S, n) ? `<button class="main" data-swapstart="${n}">귀로 연습하기</button>` : `<p class="mute">🔒 ${n === 3 ? '앞의 세 가지 중 하나에서' : `‘${esc(data.swaps[n - 1].title)}’에서`} 모든 낱말을 ${SWAP_FIRM}번씩 말하면 귀로 연습할 수 있어요. 지금은 눌러서 들어 보세요.</p>`}<p></p><button id="swapBack">돌아가기</button>`;
}
function levelCard() {
  const v = levelStatus(data, S), left = v.unit.length - v.ready;
  const text = v.cleared ? '모든 레벨을 통과했어요. 복습으로 계속 다져요.'
    : v.test ? `이 레벨의 문장을 모두 다졌어요. ${TEST_SIZE}문제 중 ${TEST_PASS}개를 맞히면 다음 레벨이 열려요.`
    : v.check ? `문장 ${v.unit.length}개를 익혔어요. 화면을 보며 3분만 확인해요. 확인하면 다음 문장이 열려요.`
    : v.learned < v.unit.length ? `이번에 다질 문장 ${v.unit.length}개 중 ${v.learned}개를 배웠어요.`
    : `이번 문장을 모두 배웠어요. 며칠 더 들으며 익히면 확인이 열려요. 아직 익히는 문장 ${left}개.`;
  const row = ([name, can], n) => `<p class="${n === v.level && !v.cleared ? '' : 'mute'}">${v.cleared || n < v.level ? '✅' : n === v.level ? '👉' : '🔒'} <b>레벨 ${n} · ${name}</b><br>${can}</p>`;
  return `<div class="card level"><b>레벨 ${v.level} · ${LEVEL[v.level][0]}</b><p class="mute">${LEVEL[v.level][1]}</p><div class="bar"><i style="width:${v.firm / v.total * 100}%"></i></div>
    <p class="mute">다진 문장 ${v.firm}/${v.total}</p><p>${text}</p>${v.test ? '<button class="main" data-exam-start="test">레벨 테스트 보기</button>' : v.check ? '<button class="main" data-exam-start="check">확인하기</button>' : ''}
    <details><summary>레벨 모두 보기</summary>${LEVEL.map(row).join('')}</details></div>`;
}
const levelText = () => { const m = maxLevel(data, S, S.set.length); return m > 5 ? '모든 길이가' : `${m}글자까지`; };
const previewView = () => `<h1>오늘의 새 표현</h1><p class="mute">뜻과 상황을 눈으로 익힌 다음, 귀로 연습하세요.</p>${upcoming().map(card).join('')}
  <button class="main" id="start">이제 귀로 연습하기</button><p></p><button id="back">돌아가기</button>`;
function phrasesView() {
  return `<h1>표현</h1><p class="mute">곡선은 소리의 높낮이예요. 한글 표기는 비슷한 소리일 뿐이니 들리는 대로 따라 하세요.</p>
    <button data-toggle-letters aria-pressed="${S.set.letters}">${S.set.letters ? '한자와 병음 숨기기' : '한자와 병음 보기'}</button><p></p>
    ${data.lessons.map((name, l) => { const its = data.items.filter(i => i.lesson === l);
      return `<details data-l="${l}" ${l === openLesson ? 'open' : ''}><summary>${esc(name)}<span class="mute">${its.filter(i => S.items[i.id]).length}/${its.length}</span></summary>
      ${its.map(i => i.id === open ? card(i) : `<button class="row" data-open="${i.id}"><span>${esc(i.ko)}</span><span class="mini" aria-hidden="true">${i.scene.slice(0, 2).map(x => esc(x[0])).join('')}</span></button>`).join('')}
      <div class="btns"><button data-lesson="${l}">이 과만 이어폰으로 듣기</button></div></details>`; }).join('')}`;
}
const card = i => `<div class="card">${scene(i)}<div class="ko">${esc(i.ko)}</div>${contour(i.tones, S.set.letters ? i.py : i.hint)}
  ${S.set.letters ? `<p class="zh" lang="zh-CN">${esc(i.zh)}</p>` : ''}
  <div class="btns"><button data-clip="${i.f}">보통</button><button data-clip="${i.s}">천천히</button><button data-clip="${i.m}">남자 목소리</button></div>
  <div class="rec" data-rec="${i.id}">${recHtml(i)}</div>
  ${i.chunks.length ? `<p class="mute">나눠서 듣기</p><div class="btns">${i.chunks.map(c => `<button data-clip="${c.c}">${esc(c.ko)}</button>`).join('')}</div>` : ''}
  ${i.steps.length ? `<p class="mute">뒤에서부터 늘려 말하기</p><div class="btns">${i.steps.map(s => `<button data-clip="${s.c}">${esc(i.hint.slice(-s.n).join(' '))}</button>`).join('')}</div>` : ''}
  <p class="mute">이럴 때 말해요</p><div class="btns"><button data-clip="${i.q.m}">상대: ${esc(i.q.ko)}${S.set.letters ? `<br><span lang="zh-CN">${esc(i.q.zh)}</span>` : ''}</button></div></div>`;

/* ---------- 그림 퀴즈 ---------- */
const ROUND = 10;
let quizKind = 'pic', pq = null;
const newRound = () => { pq = { n: 0, right: 0, recent: [], retry: [], over: false }; nextPic(); };
function nextPic() {
  if (pq.n >= ROUND) { pq.over = true; return; }
  pq.n++;
  const k = pq.retry.findIndex(r => r.at <= pq.n), again = k < 0 ? null : pq.retry.splice(k, 1)[0].id;
  Object.assign(pq, pictureQuestion(data, S, { recent: pq.recent.slice(-4), retry: again, length: S.set.length }), { pick: null });
  pq.recent.push(pq.answer.id);
}
function answerPic(id) {
  if (!pq.pick) {
    pq.pick = id;
    if (id === pq.answer.id) pq.right++;
    else { pq.retry.push({ id: pq.answer.id, at: pq.n + 3 }); markWeak(S, pq.answer.id, localDay()); save(); }
    render();
    return playClip(pq.answer.f, $('#picTone .contour'));
  }
  playClip(data.items.find(i => i.id === id).f);
}
// 화면 아래(메뉴 바로 위)에 늘 붙어 있는 진행 버튼. 답을 고르기 전에는 흐리게 보인다
const dock = (id, label, on) => `<div class="dock"><button class="main" id="${id}" ${on ? '' : 'disabled'}>${label}</button></div>`;
function picView() {
  if (!pq) return `<p class="mute">중국어를 듣고 맞는 그림을 고르세요. 한 번에 ${ROUND}문제예요.</p>
    ${activeItems(data, S, S.set.length).length < QUIZ_MIN ? '<p class="mute">아직 배운 표현이 적어서 앞 과의 표현도 함께 나와요.</p>' : ''}<button class="main" id="picStart">시작하기</button>`;
  if (pq.over) return `<div class="stage"><p class="mute">결과</p><div class="ko">${ROUND}문제 중 ${pq.right}개 맞혔어요</div><p>${pq.right === ROUND ? '귀로 듣고 바로 뜻을 떠올렸네요.' : '틀린 표현 중 배운 것은 내일 이어폰 복습에 나와요.'}</p></div><button class="main" id="picStart">한 번 더 하기</button>`;
  const ok = pq.pick === pq.answer.id;
  return `<p class="mute">${pq.n} / ${ROUND}</p><div class="btns two"><button class="main" id="picHear">🔊 다시 듣기</button><button id="picSlow">천천히</button></div>
    <p class="msg ${ok ? 'good' : 'bad'}" role="status">${!pq.pick ? '' : ok ? '맞아요!' : '초록색 테두리가 정답이에요. 눌러서 비교해 보세요.'}</p>
    <div class="quiz">${pq.choices.map((c, n) => `<button data-pic="${c.id}" aria-label="그림 ${n + 1}${pq.pick ? ': ' + esc(c.ko) : ''}" class="${!pq.pick ? '' : c.id === pq.answer.id ? 'right' : c.id === pq.pick ? 'wrong' : ''}">${scene(c)}</button>`).join('')}</div>
    ${pq.pick ? `<div class="card" id="picTone">${contour(pq.answer.tones, S.set.letters ? pq.answer.py : pq.answer.hint)}<div id="picKo"><button id="picMean">뜻 보기</button></div></div>` : ''}
    ${dock('picNext', pq.n < ROUND ? '다음 문제' : '결과 보기', pq.pick)}`;
}
/* ---------- 단계 테스트 ---------- */
let exam = null;
function examView() {
  const e = exam;
  const size = e.qs.length, title = e.kind === 'test' ? '레벨 테스트' : '확인하기';
  if (e.over) return `<div class="stage"><p class="mute">${title} 결과</p><div class="ko">${size}문제 중 ${size - e.wrong.length}개 성공</div>
      <p>${e.kind === 'check' ? (e.wrong.length ? '맞힌 문장은 다졌어요. 나머지는 내일부터 다시 익혀요.' : '모두 다졌어요! 다음 문장으로 넘어가요.')
        : e.pass ? (e.last ? '마지막 레벨까지 통과했어요. 정말 대단해요!' : '통과했어요! 다음 레벨이 열렸어요.') : '아직 조금 부족해요. 틀린 문장을 다시 다진 뒤 도전해요.'}</p></div>
    ${e.wrong.length ? `<h2>내일 다시 나올 문장</h2>${e.wrong.map(id => card(data.items.find(i => i.id === id))).join('')}` : ''}<button class="main" id="examEnd">확인</button>`;
  const q = e.qs[e.n], head = `<h1>${title}</h1><p class="mute">${e.n + 1} / ${size}</p>`, go = e.n + 1 < size ? '다음 문제' : '결과 보기';
  if (q.type === 'listen') return `${head}<p>듣고 맞는 그림을 고르세요.</p><button class="main" id="examHear">🔊 다시 듣기</button>
    <p class="msg ${e.pick === q.item.id ? 'good' : 'bad'}" role="status">${!e.pick ? '' : e.pick === q.item.id ? '맞아요!' : '초록색 테두리가 정답이에요.'}</p>
    <div class="quiz">${q.choices.map((c, n) => `<button data-exam="${c.id}" aria-label="그림 ${n + 1}" class="${!e.pick ? '' : c.id === q.item.id ? 'right' : c.id === e.pick ? 'wrong' : ''}">${scene(c)}</button>`).join('')}</div>
    ${dock('examNext', go, e.pick)}`;
  return `${head}<p>중국어로 소리 내어 말한 다음 정답을 들으세요.</p><div class="card" id="examCard">${scene(q.item)}<div class="ko">${esc(q.item.ko)}</div>${e.shown ? contour(q.item.tones, S.set.letters ? q.item.py : q.item.hint) : ''}</div>
    <div class="rec" data-rec="${q.item.id}">${recHtml(q.item)}</div>
    ${e.shown ? '<p>내가 한 말과 같았나요?</p><div class="btns two"><button class="main" id="examYes">맞게 말했어요</button><button id="examNo">아직 어려워요</button></div><button id="examHear">🔊 다시 듣기</button>' : '<button class="main" id="examShow">말했어요, 정답 듣기</button>'}`;
}
const examPlay = () => { const q = exam.qs[exam.n]; playClip(q.type === 'listen' ? q.item[q.voice] : q.item.f, $('#examCard .contour')); };
function examMove() {
  recReset(); exam.n++; exam.pick = null; exam.shown = false;
  if (exam.n >= exam.qs.length) {
    exam.over = true; const day = localDay();
    if (exam.kind === 'test') { exam.pass = gradeTest(S, exam.wrong, day); exam.last = S.passed >= 99; }
    else { gradeCheck(S, exam.unit, exam.wrong, day); for (const id of exam.wrong) markWeak(S, id, day); }
    save();
  }
  render(); scrollTo(0, 0);
  if (!exam.over && exam.qs[exam.n].type === 'listen') examPlay();
}
const quizView = () => exam ? examView() : `<h1>퀴즈</h1><div class="seg"><button data-quiz="pic" aria-pressed="${quizKind === 'pic'}">그림 고르기</button><button data-quiz="tone" aria-pressed="${quizKind === 'tone'}">성조 듣기</button></div>${quizKind === 'pic' ? picView() : tonesView()}`;

/* ---------- 성조 퀴즈 ---------- */
let q = null, score = [0, 0];
const NAMES = ['', '높고 평평하게', '아래에서 위로', '낮게 깔고', '위에서 뚝'];
function newQ() { const ks = Object.keys(data.tones), k = ks[Math.random() * ks.length | 0]; q = { k, t: 1 + (Math.random() * 4 | 0), pick: 0 }; }
function tonesView() {
  if (!q) newQ();
  return `<p class="mute">같은 소리도 높낮이가 다르면 다른 말이 돼요. 듣고 맞는 곡선을 고르세요.</p>
    <button class="main" id="hear">소리 듣기</button>
    <p class="msg ${q.pick === q.t ? 'good' : 'bad'}">${!q.pick ? '' : q.pick === q.t ? '맞아요!' : `정답은 ‘${NAMES[q.t]}’예요. 눌러서 비교해 보세요.`}</p>
    <div class="quiz">${[1, 2, 3, 4].map(t => `<button data-pick="${t}">${contour([t]).replace('viewBox="0 0 240 68"', 'viewBox="90 0 60 68"')}${NAMES[t]}</button>`).join('')}</div>
    <p class="mute">${score[1] ? `${score[1]}문제 중 ${score[0]}개 맞혔어요` : ''}</p>${dock('nextq', '다음 문제', q.pick)}`;
}

function render() {
  if (!data) return;
  view.innerHTML = { listen: listenView, phrases: phrasesView, quiz: quizView }[tab]();
  document.querySelectorAll('nav button').forEach(b => b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (tab === 'listen' && plan) { showSeg(); if (!endless) $('.bar i').style.width = `${player.currentTime / plan.total * 100}%`; }
  offlineText();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !data) return; const d = b.dataset;
  if (d.recgo) recGo(d.recgo);
  else if ('recstop' in d) rec?.stop?.();
  else if (d.recplay) recPlay(d.recplay);
  else if (d.tab) { recReset(); tab = d.tab; preview = false; swapOpen = null; exam = null; render(); scrollTo(0, 0); }
  else if (d.set) { S.set[d.set] = isNaN(d.v) ? d.v : +d.v; save(); render(); }
  else if (d.clip) { const it = data.items.find(i => [i.f, i.s, i.m].includes(d.clip)); playClip(d.clip, it && b.closest('.card')?.querySelector('.contour')); }
  else if (d.open) { recReset(); open = d.open; const i = data.items.find(i => i.id === open); openLesson = i.lesson; render(); playClip(i.f, $('.card .contour')); }
  else if (d.lesson) start(+d.lesson);
  else if (d.swap) { swapOpen = +d.swap; render(); scrollTo(0, 0); }
  else if (d.swapstart) start('swap' + d.swapstart);
  else if (d.quiz) { quizKind = d.quiz; render(); }
  else if (d.pic) answerPic(d.pic);
  else if (d.examStart) {
    player.pause(); unhold(); const unit = levelStatus(data, S).unit.map(i => i.id);
    exam = { kind: d.examStart, unit, qs: d.examStart === 'test' ? makeTest(data, S) : makeCheck(data, S), n: 0, wrong: [], pick: null, shown: false };
    tab = 'quiz'; render(); scrollTo(0, 0); if (exam.qs[0].type === 'listen') examPlay();
  }
  else if (d.exam) {
    if (!exam.pick) { exam.pick = d.exam; const a = exam.qs[exam.n].item; if (d.exam !== a.id) exam.wrong.push(a.id); render(); }
    playClip(data.items.find(i => i.id === d.exam).f);
  }
  else if ('toggleLetters' in d) { S.set.letters = !S.set.letters; save(); render(); }
  else if (d.pick) {
    if (!q.pick) { q.pick = +d.pick; score[1]++; if (q.pick === q.t) score[0]++; render(); }
    playClip(data.tones[q.k][+d.pick - 1]);
  }
  else ({ start: () => start(), more: () => { extra += 3; start(); }, toggle, next, again, said: press,
    look: () => { preview = true; render(); scrollTo(0, 0); }, back: () => { preview = false; render(); }, swapBack: () => { swapOpen = null; one.pause(); render(); scrollTo(0, 0); },
    examHear: examPlay, examNext: examMove, examYes: examMove, examShow: () => { exam.shown = true; render(); examPlay(); },
    examNo: () => { exam.wrong.push(exam.qs[exam.n].item.id); examMove(); }, examEnd: () => { exam = null; tab = 'listen'; render(); scrollTo(0, 0); },
    picStart: () => { newRound(); render(); playClip(pq.answer[pq.voice]); },
    picHear: () => playClip(pq.answer[pq.voice]), picSlow: () => playClip(pq.answer.s),
    picNext: () => { nextPic(); render(); scrollTo(0, 0); if (!pq.over) playClip(pq.answer[pq.voice]); },
    picMean: () => { $('#picKo').textContent = pq.answer.ko; },
    reveal: () => { b.parentElement.innerHTML = talk(plan.segs[cur]); },
    stop: () => { player.pause(); unhold(); plan = null; forget(); render(); },
    hear: () => playClip(data.tones[q.k][q.t - 1]), nextq: () => { newQ(); render(); playClip(data.tones[q.k][q.t - 1]); } })[b.id]?.();
});
view.addEventListener('toggle', e => { if (e.target.open && e.target.dataset.l) openLesson = +e.target.dataset.l; }, true);
document.addEventListener('visibilitychange', () => { save(); if (document.hidden && rec?.phase === 'on') { recReset(); recShow(); } if (!document.hidden && !plan) render(); });

/* ---------- 오프라인 저장 ---------- */
let off = '';
const offlineText = () => { const el = $('#offline'); if (el) el.textContent = off; };
async function saveOffline() {
  if (!('serviceWorker' in navigator)) { off = '지금 주소에서는 인터넷 연결이 필요해요.'; return offlineText(); }
  try {
    await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
    const c = await caches.open('teumeo-audio'), all = Object.keys(data.dur);
    const have = new Set((await c.keys()).map(r => r.url.split('/').pop().replace('.mp3', '')));
    const need = all.filter(n => !have.has(n));
    for (let i = 0; i < need.length; i += 12) {
      off = `오프라인용 소리 저장 중 ${Math.round((all.length - need.length + i) / all.length * 100)}%`; offlineText();
      await c.addAll(need.slice(i, i + 12).map(url));
    }
    off = '소리를 모두 저장했어요. 인터넷 없이도 들을 수 있어요.';
  } catch { off = '오프라인 저장을 마치지 못했어요. 다음에 열 때 이어서 저장할게요.'; }
  offlineText();
}
try { const r = await fetch('data/lessons.json', { cache: 'no-cache' }); if (!r.ok) throw 0; data = await r.json(); await restore(); render(); saveOffline(); }
catch { view.innerHTML = '<h1>내용을 불러오지 못했어요</h1><p>인터넷 연결을 확인하고 새로고침해 주세요.</p>'; }
