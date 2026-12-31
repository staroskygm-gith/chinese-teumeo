// 이어폰 세션 구성: 순수 함수만 둔다 (Node 테스트 가능).
export const FRAME_BYTES = 192, FRAME_SEC = 0.024;
export const INTERVALS = [0, 1, 2, 4, 7, 15, 30, 60]; // 단계별 다음 복습까지의 일수

export const localDay = (d = new Date()) =>
  Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
export const framesFor = sec => Math.max(1, Math.round(sec / FRAME_SEC));

const pause = sec => ({ sil: framesFor(sec) });

// 레벨 0~3은 문장 길이로 나눈다: 1~2글자 → 3 → 4~5 → 그 이상
export const LEVELS = [2, 3, 5, 99];
export const levelOf = it => LEVELS.find(n => it.py.length <= n);
export function maxLevel(data, progress, length = 'auto') {
  if (length !== 'auto') return length || 99;
  return LEVELS.find(n => n > (progress.passed || 0)) ?? 99;   // 통과한 레벨의 다음
}
// 묶음: 지금 레벨에서 아직 다지지 못한(ok가 아닌) 문장 6개. 배운 것부터 채우므로 이미 배운 문장은 확인만 하면 된다.
export const UNIT = 6, CHECK_STAGE = 3, REVISIT = 2;
export function unitItems(data, progress) {
  const max = maxLevel(data, progress), st = i => progress.items[i.id];
  const rest = data.items.filter(i => levelOf(i) === max && !st(i)?.ok);
  return [...rest.filter(st), ...rest.filter(i => !st(i))].slice(0, UNIT);
}
// length: 'auto'(레벨과 묶음대로) | 3(짧게만) | 0(길이 상관없이 과 순서대로)
export function newItems(data, progress, length = 'auto', lesson = null) {
  const list = data.items.filter(i => !progress.items[i.id] && (lesson === null || i.lesson === lesson));
  if (length === 0 || lesson !== null) return list;
  const max = maxLevel(data, progress, length);
  if (length !== 'auto') return list.filter(i => levelOf(i) <= max).sort((a, b) => levelOf(a) - levelOf(b));
  return [...list.filter(i => levelOf(i) < max), ...unitItems(data, progress).filter(i => !progress.items[i.id])];
}
// 묶음을 모두 배우고 다음 날 이후 복습까지 하면 확인이 열린다. 레벨의 문장을 모두 다지면 레벨 테스트가 열린다.
export const TEST_SIZE = 10, TEST_PASS = 8;
export function levelStatus(data, progress) {
  const max = maxLevel(data, progress), items = data.items.filter(i => levelOf(i) === max), unit = unitItems(data, progress);
  const cleared = (progress.passed || 0) >= 99, firm = items.filter(i => progress.items[i.id]?.ok).length;
  const learned = unit.filter(i => progress.items[i.id]).length, ready = unit.filter(i => progress.items[i.id]?.stage >= CHECK_STAGE).length;
  return { level: LEVELS.indexOf(max), max, total: items.length, firm, unit, learned, ready, cleared,
    check: !cleared && unit.length > 0 && ready === unit.length, test: !cleared && firm === items.length };
}
const shuffled = (a, rnd) => a.map(x => [rnd(), x]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const questions = (data, progress, items, rnd) => items.map((item, n) => n % 2 ? { type: 'speak', item }
  : { type: 'listen', item, ...pictureQuestion(data, progress, { retry: item.id, rnd }) });
// 확인: 묶음의 문장 전부와, 전에 다진 문장 두 개
export function makeCheck(data, progress, rnd = Math.random) {
  const max = maxLevel(data, progress), old = data.items.filter(i => progress.items[i.id]?.ok && levelOf(i) <= max);
  return questions(data, progress, shuffled([...unitItems(data, progress), ...shuffled(old, rnd).slice(0, REVISIT)], rnd), rnd);
}
// 맞힌 문장만 다진 문장이 된다. 틀린 문장은 내일부터 다시 익혀 다음 묶음에서 확인한다.
export function gradeCheck(progress, ids, wrongIds, day) {
  for (const id of ids) if (wrongIds.includes(id)) loosen(progress, id, day); else progress.items[id].ok = true;
}
function loosen(progress, id, day) {
  const p = progress.items[id]; if (!p) return;
  delete p.ok; p.stage = 1; p.due = day + 1; p.last = day;
}
export function makeTest(data, progress, rnd = Math.random) {
  const max = maxLevel(data, progress);
  return questions(data, progress, shuffled(data.items.filter(i => levelOf(i) === max), rnd).slice(0, TEST_SIZE), rnd);
}
// 통과하면 다음 레벨이 열리고, 아니면 틀린 문장을 다시 다진 뒤 도전한다.
export function gradeTest(progress, wrongIds, day) {
  const pass = TEST_SIZE - wrongIds.length >= TEST_PASS;
  for (const id of wrongIds) if (pass) markWeak(progress, id, day); else loosen(progress, id, day);
  if (pass) progress.passed = LEVELS.find(n => n > (progress.passed || 0)) ?? 99;
  return pass;
}
// 배운 3글자 이하는 레벨 0에서도 계속 복습하고, 더 긴 문장은 그 레벨이 될 때까지 쉰다
export const activeItems = (data, progress, length = 'auto') => {
  const max = Math.max(3, maxLevel(data, progress, length));
  return data.items.filter(i => progress.items[i.id] && levelOf(i) <= max);
};

// 한국어 도움은 표현마다 단계에 따라 천천히 줄어든다: 2 = 뜻을 먼저, 1 = 내 대답의 뜻은 떠올린 뒤에(2주쯤), 0 = 중국어 먼저, 뜻은 맨 끝에(한 달쯤)
// 한국어가 아예 없는 것은 '중국어만' 모드(ko === 'none')뿐이다.
export const ZH_STAGE = 6, ZH_GUIDE_COUNT = 30;
export const zhOnlyCount = progress => Object.values(progress.items).filter(i => i.stage >= ZH_STAGE).length;
export function helpFor(stage, mode) {
  if (mode === 'ko') return 2;
  if (mode === 'zh') return 0;
  return stage >= ZH_STAGE ? 0 : stage === ZH_STAGE - 1 ? 1 : 2;
}
export const GUARD = 1.2, MAX_REPEAT = 5;

export function kindFor(stage, mode, turnNo) {
  const help = helpFor(stage, mode), odd = turnNo % 2 === 1;
  if (help === 0) return turnNo % 4 === 3 ? 'echo' : 'dialog';
  if (stage < 2) return 'recall';
  if (help === 1) return odd ? 'listen' : 'dialog';
  return odd ? 'dialog' : turnNo % 4 === 2 ? 'listen' : 'recall';
}

// ko: 새 표현에서 한국어를 얼마나 쓰는가. 'full' | 'once'(뜻 한 번만) | 'none'
export function partsFor(kind, it, { dur, cues, pauseScale = 1, help = 2, ko = 'full', gate = false, easy = false, qa = null }) {
  const turn = (clip, extra) => pause((dur[clip] * 1.2 + extra) * pauseScale);
  const q = it.q;
  // 따라 말하기. gate면 두 번 말할 틈을 주고, 버튼을 눌러야 'ok' 소리와 함께 넘어간다.
  // 틈 뒤의 여유 무음(GUARD)은 화면이 꺼져 이벤트가 늦게 와도 다음 소리가 새어 나오지 않게 한다.
  const say = (clip, extra) => gate
    ? [clip, { ...pause(((clip === it.s ? dur[it.f] * 1.4 : dur[clip] * 1.2) * 2 + 1.6) * pauseScale), gate: true }, pause(GUARD), 'ok', pause(.3)]
    : [clip, turn(clip, extra)];
  // 대화의 대답. gate면 상대 말부터 들려주고, 누를 때까지 상대 말과 대답을 함께 반복한다.
  const reply = (extra, mean = false) => {
    const k = mean ? [it.k, pause(.3)] : [];
    if (!gate) return [...(help === 1 ? k : []), ...say(it.f, extra)];
    const [clip, gap, ...rest] = say(it.f, extra);
    return [q.m, pause(.5), ...k, clip, { ...gap, back: 3 + k.length }, ...rest];
  };
  // 반복할 때 뜻도 함께 들려준다
  const sayKo = (clip, extra, mean = it.k) => {
    if (!gate) return say(clip, extra);
    const [c, gap, ...rest] = say(clip, extra);
    return [mean, pause(.3), c, { ...gap, back: 3 }, ...rest];
  };
  const after = help === 0 && ko !== 'none' ? [it.k, pause(.7)] : [];   // 중국어로 먼저 해 본 뒤 뜻 확인
  // 떠올려 말하기. 먼저 말했으면 눌러서 바로 정답을 들을 수 있다.
  const ask = extra => ['chime', gate ? { ...turn(it.f, extra), skip: true } : turn(it.f, extra)];
  const model = easy ? it.s : it.f;   // 아직 낯선 긴 문장은 정답도 천천히
  if (kind === 'learn') {
    const p = [cues.new, pause(.3)];
    if (ko !== 'none') p.push(it.k, pause(.6));
    p.push(it.f, pause(.9), it.s, turn(it.s, .8));
    if (it.chunks.length) {
      p.push(cues.chunk, pause(.3));
      for (const c of it.chunks) {
        p.push(c.c, pause(.4));
        if (it.steps.length) p.push(...(ko === 'full' ? [c.k, pause(.4)] : []), c.c, pause(.6));
        else p.push(...(ko === 'full' ? (gate ? sayKo(c.c, .8, c.k) : [c.k, pause(.4), ...say(c.c, .8)]) : say(c.c, .8)));
      }
      for (const s of it.steps) p.push(...say(s.c, .8));
    }
    p.push(cues.whole, pause(.3), ...(ko === 'full' ? sayKo : say)(it.s, .8), ...say(it.f, .8));
    p.push(cues.you, pause(.3), ko === 'full' ? it.k : q.m, pause(.15), ...ask(2), ...(ko === 'full' ? sayKo(it.f, .6) : reply(.6)));
    return p;
  }
  if (kind === 'relearn') return partsFor('learn', it, { dur, cues, pauseScale, help, ko, gate, easy }).slice(2);   // '새로운 표현' 안내 빼고
  if (kind === 'dialog') {
    const p = [q.m, pause(.4)];
    if (help >= 1) p.push(q.k, pause(.5), q.m, pause(.3));
    if (help >= 2) p.push(it.k, pause(.15));
    p.push(...ask(2.2), ...reply(.8, help >= 1), ...(after.length ? [q.k, pause(.4), ...after] : []));
    if (help === 0 && !gate) p.push(q.m, pause(.3), it.f, pause(.9));
    return p;
  }
  // 바꿔 말하기: 새 낱말 → 낱말을 문장에 넣기, 낱말만 듣고 문장 말하기, 값을 묻고 대답 알아듣기
  if (kind === 'swapNew') return [cues.word, pause(.3), it.word.k, pause(.4), it.word.c, pause(.6), ...sayKo(it.word.c, .8, it.word.k),
    cues.put, pause(.3), it.k, pause(.15), ...ask(2), ...sayKo(it.s, .8), ...say(it.f, .8)];
  if (kind === 'swapWord') return [it.word.k, pause(.15), ...ask(2), it.m, pause(.5), ...sayKo(it.f, .7)];
  if (kind === 'swapAsk') return [qa.k, pause(.15), 'chime', { ...turn(qa.f, 1.6), ...(gate ? { skip: true } : {}) }, qa.f, pause(.6), it.m, turn(it.m, 1.6), it.k, pause(.4), ...sayKo(it.f, .7)];
  if (kind === 'echo') return [it.m, turn(it.m, 1), ...say(it.f, 1), ...after];
  if (kind === 'listen')
    return [it.m, turn(it.m, 1.6), ...(gate ? sayKo(it.f, .8) : [it.k, pause(.5), ...say(it.f, .8)])];
  if (gate) return [it.k, pause(.15), ...ask(2), it.m, pause(.5), ...sayKo(model, .7)];
  return [it.k, pause(.15), ...ask(2), ...say(model, .7), it.m, turn(it.m, .4)];
}

export const partSec = (p, dur) => typeof p === 'string' ? dur[p] : p.sil * FRAME_SEC;

// 부분들을 이어 한 구간으로 만들고, 누를 수 있는 틈의 시각을 적는다. 반환값: 끝나는 시각
function addSeg(segs, dur, kind, item, parts, help = 2, more = {}) {
  const start = segs.at(-1)?.end || 0, gates = [], skips = [], starts = [], guard = framesFor(GUARD) * FRAME_SEC;
  let t = start;
  for (const p of parts) {
    const len = partSec(p, dur);
    if (p.gate) gates.push({ from: starts.at(-(p.back || 1)), start: t, end: t + len, ok: t + len + guard, after: t + len + guard + dur.ok });
    if (p.skip) skips.push({ start: t, end: t + len });
    starts.push(t); t += len;
  }
  segs.push({ kind, item, parts, start, end: t, help, gates, skips, ...more });
  return t;
}

export function buildPlan(data, progress, { day, minutes = 10, newLimit = 5, pauseScale = 1, lesson = null, mode = 'auto', gate = false, length = 'auto', chain = false, first = true, heard = new Map() }) {
  // 안내 말도 충분히 익숙해지면 중국어로 바뀐다
  const zhGuide = mode === 'zh' || (mode === 'auto' && zhOnlyCount(progress) >= ZH_GUIDE_COUNT);
  const cues = zhGuide ? data.cuesZh : data.cues;
  const ko = mode === 'zh' ? 'none' : zhGuide ? 'once' : 'full';
  const ctx = { dur: data.dur, cues, pauseScale, ko, gate };
  const st = id => progress.items[id];
  let known = lesson === null ? activeItems(data, progress, length) : data.items.filter(i => st(i.id) && i.lesson === lesson);
  if (!known.length && lesson === null && !newItems(data, progress, length).slice(0, Math.max(0, newLimit)).length) known = data.items.filter(i => st(i.id));
  const due = known.filter(i => st(i.id).due <= day).sort((a, b) => st(a.id).due - st(b.id).due);
  const news = newItems(data, progress, length, lesson).slice(0, Math.max(0, newLimit));

  const target = minutes * 60, segs = [], lastPos = new Map();
  const pool = [...known]; let t = 0, pending = [], recalls = 0, fills = 0;
  const unit = lesson === null && length === 'auto' ? new Set(unitItems(data, progress).map(i => i.id)) : new Set();

  const push = (kind, item, parts, help = 2) => { t = addSeg(segs, data.dur, kind, item, parts, help); };
  const add = (kind, it) => {
    const help = kind === 'learn' || kind === 'relearn' ? (ko === 'none' ? 0 : 2) : helpFor(st(it.id)?.stage || 0, mode);
    push(kind, it, partsFor(kind, it, { ...ctx, help, easy: it.py.length >= 5 && (st(it.id)?.stage || 0) < 3 }), help);
    lastPos.set(it.id, segs.length);
    if (kind !== 'learn') recalls++;
  };
  // 닷새 넘게 쉰 낯선 긴 문장은 늘려 말하기부터 다시
  const rusty = it => { const s = st(it.id); return s && !lastPos.has(it.id) && it.steps.length > 0 && s.stage < 3 && day - s.last >= 5; };
  const review = it => add(rusty(it) ? 'relearn' : kindFor(st(it.id)?.stage || 0, mode, recalls), it);

  if (!known.length && !news.length) return { segs, total: 0 };
  push('cue', null, first ? [cues.start, pause(.8)] : [pause(.3)]);
  while (t < target) {
    const n = segs.length, last = segs[n - 1];
    const ready = pending.filter(p => p.at <= n && last.item !== p.item).sort((a, b) => a.at - b.at)[0];
    if (ready) { pending = pending.filter(p => p !== ready); review(ready.item); continue; }
    const warm = !due.length || recalls >= 2;            // 복습 두 개로 몸풀기 후 새 표현
    if (news.length && warm && last.kind !== 'learn' && t < target * .75) {
      const it = news.shift(); add('learn', it); pool.push(it);
      for (const gap of [2, 5, 10]) pending.push({ item: it, at: segs.length + gap });
      continue;
    }
    if (due.length) { review(due.shift()); continue; }
    // 남는 시간: 가장 오래전에 나온 표현을, 고른 시간이 찰 때까지. 둘 중 하나는 지금 다지는 문장(방금 나온 것은 빼고)
    const focus = fills++ % 2 ? [] : pool.filter(i => unit.has(i.id) && segs.length - (lastPos.get(i.id) || -9) >= 4);
    const filler = (focus.length ? focus : pool.filter(i => i !== last.item))
      .sort((a, b) => (lastPos.get(a.id) || 0) - (lastPos.get(b.id) || 0) || (heard.get(a.id) || 0) - (heard.get(b.id) || 0) || (st(a.id)?.last || 0) - (st(b.id)?.last || 0))[0];
    if (filler) { review(filler); continue; }
    if (news.length) { const it = news.shift(); add('learn', it); pool.push(it); continue; }
    if (pending.length) { const p = pending.shift(); review(p.item); continue; }
    break;
  }
  if (!chain) push('cue', null, [cues.end, pause(.5)]);   // 계속 듣기는 끝인사 없이 다음 묶음으로 이어진다
  return { segs, total: t };
}

// 하루에 한 번만 단계가 오른다. hard면 내일 다시.
export function markDone(progress, id, day) {
  const p = progress.items[id];
  const d = progress.days[day] ??= { sec: 0, fresh: 0 };
  if (!p) { progress.items[id] = { stage: 1, due: day + 1, last: day }; d.fresh++; return; }
  if (p.last !== day && p.due <= day) {
    p.stage = Math.min(p.stage + 1, INTERVALS.length - 1); p.due = day + INTERVALS[p.stage];
  }
  p.last = day;
}
export function markHard(progress, id, day) {
  const p = progress.items[id]; if (!p) return;
  p.stage = Math.max(1, p.stage - (p.hard === day ? 0 : 2)); p.due = day + 1; p.last = day; p.hard = day;
}

export function assemble(plan, clips, silence) {
  const frame = silence.slice(FRAME_BYTES * 10, FRAME_BYTES * 11);
  const quiet = new Uint8Array(FRAME_BYTES * 400);
  for (let i = 0; i < 400; i++) quiet.set(frame, i * FRAME_BYTES);
  const out = [];
  for (const s of plan.segs) for (const p of s.parts) {
    if (typeof p === 'string') { out.push(clips.get(p)); continue; }
    for (let n = p.sil; n > 0; n -= 400) out.push(quiet.subarray(0, Math.min(n, 400) * FRAME_BYTES));
  }
  return out;
}

// 퀴즈에서 틀리면 단계는 그대로 두고 복습만 내일로 당긴다
export function markWeak(progress, id, day) {
  const p = progress.items[id]; if (p) p.due = Math.min(p.due, day + 1);
}

// 그림 퀴즈: 배운 표현에서 낸다. 6개가 안 되면 앞 과의 표현으로 채운다.
export const QUIZ_MIN = 6;
export function pictureQuestion(data, progress, { recent = [], retry = null, rnd = Math.random, length = 'auto' } = {}) {
  const known = activeItems(data, progress, length);
  const pool = known.length >= QUIZ_MIN ? known
    : [...known, ...newItems(data, progress, length).slice(0, QUIZ_MIN - known.length)];
  const pick = a => a[Math.floor(rnd() * a.length)];
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = pool.filter(i => !recent.includes(i.id));
  const answer = pool.find(i => i.id === retry) || pick(fresh.length ? fresh : pool);
  const head = i => i.scene.slice(0, 2).map(x => x[0]).join();   // 앞 그림 두 개가 같으면 헷갈리므로 함께 내지 않음
  const choices = [answer];
  for (const i of [...shuffle(pool), ...shuffle(data.items)]) {
    if (choices.length === 4) break;
    if (choices.every(c => c.id !== i.id && head(c) !== head(i))) choices.push(i);
  }
  return { answer, choices: shuffle(choices), voice: rnd() < .5 ? 'f' : 'm' };
}

// 진행 버튼과 자동 반복의 판단. 반환값: 이동할 위치(초) 또는 null
export function pressAt(seg, t, reps) {
  const g = seg.gates.find(g => t >= (reps ? g.from : g.start - .3) && t < g.ok);
  if (g) return g.ok;
  const s = seg.skips.find(s => t >= s.start && t < s.end);
  return s ? s.end : null;
}
export function waitAt(seg, t, reps) {
  const g = seg.gates.find(g => t >= g.end && t < g.ok);
  if (!g) return null;
  return reps < MAX_REPEAT ? { to: g.from, repeat: true } : { to: g.after, repeat: false };
}

/* 바꿔 말하기: 문장 틀 하나에 낱말만 바꿔 말한다. 레벨 기록(items)과 따로 progress.swap에 { n, last, born }으로 남긴다. */
export const SWAP_NEW = 3;   // 틀마다 하루에 새로 배우는 낱말 수
export const allItems = data => [...data.items, ...data.swaps.flatMap(s => s.items)];
// 처음 세 틀은 늘 열려 있다. 그 뒤는 앞 틀의 낱말을 모두 SWAP_FIRM번 이상 말하면 하나씩 열린다. 섞어 말하기는 낱말 3개를 배운 틀이 둘이면 열린다.
export const SWAP_FREE = 3, SWAP_FIRM = 8;
const swapFirm = (set, rec) => set.items.every(i => rec[i.id]?.n >= SWAP_FIRM);
export function swapUnlocked(data, progress, n) {
  const rec = progress.swap || {}, sets = data.swaps;
  if (n === 'mix') return sets.filter(s => s.items.filter(i => rec[i.id]).length >= SWAP_NEW).length >= 2;
  if (n < SWAP_FREE || sets[n].items.some(i => rec[i.id])) return true;
  return n === SWAP_FREE ? sets.slice(0, SWAP_FREE).some(s => swapFirm(s, rec)) : swapFirm(sets[n - 1], rec);
}
// 섞어 말하기: 배운 낱말만, 바로 앞과 다른 틀로. 어떤 틀인지 스스로 골라야 하므로 낱말만 들려주지 않고 뜻 전체를 들려준다.
function buildMix(data, progress, { day, minutes = 10, pauseScale = 1, gate = false, chain = false, first = true, heard = new Map(), rnd = Math.random }) {
  const rec = progress.swap || {}, segs = [], pos = new Map(), { cues, dur } = data;
  const pool = shuffled(data.swaps.flatMap(s => s.items).filter(i => rec[i.id]), rnd);
  let t = addSeg(segs, dur, 'frame', null, first ? [cues.mix, pause(.8)] : [pause(.3)], 2, { text: '여러 문장 섞어 말하기' }), turns = 0;
  while (t < minutes * 60) {
    const last = segs.at(-1).item, other = pool.filter(i => i.swap !== last?.swap);
    const it = (other.length ? other : pool).sort((a, b) => (pos.get(a.id) || 0) - (pos.get(b.id) || 0) || (heard.get(a.id) || 0) - (heard.get(b.id) || 0))[0];
    const qa = data.swaps[it.swap].ask, kind = turns % 3 < 2 ? 'recall' : qa ? 'swapAsk' : 'dialog';
    t = addSeg(segs, dur, kind, it, partsFor(kind, it, { dur, cues, pauseScale, gate, qa }));
    pos.set(it.id, segs.length); turns++;
  }
  if (!chain) t = addSeg(segs, dur, 'cue', null, [cues.end, pause(.5)]);
  return { segs, total: t };
}
export function buildSwap(data, progress, n, opts) {
  if (n === 'mix') return buildMix(data, progress, opts);
  const { day, minutes = 10, pauseScale = 1, gate = false, chain = false, first = true, heard = new Map() } = opts;
  const set = data.swaps[n], rec = progress.swap || {}, segs = [], ctx = { dur: data.dur, cues: data.cues, pauseScale, gate, qa: set.ask };
  const count = new Map(set.items.map(i => [i.id, rec[i.id]?.n || 0])), pos = new Map();
  const pool = set.items.filter(i => rec[i.id]);
  const news = set.items.filter(i => !rec[i.id]).slice(0, Math.max(0, SWAP_NEW - pool.filter(i => rec[i.id].born === day).length));
  const add = (kind, item, parts, more) => addSeg(segs, data.dur, kind, item, parts, 2, more);
  const { c, k } = set.frame;
  let t = add('frame', null, first ? [data.cues.swap, pause(.5), k, pause(.4), c, pause(.8), k, pause(.4), c, pause(1.2)] : [pause(.3)], { text: set.title }), turns = 0, since = 9;
  while (t < minutes * 60) {
    const last = segs.at(-1).item;
    if (news.length && (pool.length < 2 || since >= 4)) {      // 낱말 둘은 있어야 바꿔 말할 수 있다. 그 뒤로는 네 번 연습하고 하나씩
      const it = news.shift(); t = add('swapNew', it, partsFor('swapNew', it, ctx));
      pool.push(it); pos.set(it.id, segs.length); since = 0; continue;
    }
    const it = pool.filter(i => i !== last || pool.length === 1).sort((a, b) => (pos.get(a.id) || 0) - (pos.get(b.id) || 0) || count.get(a.id) - count.get(b.id) || (heard.get(a.id) || 0) - (heard.get(b.id) || 0))[0];
    const seen = count.get(it.id);
    const kind = seen < 2 ? 'recall' : set.ask ? ['swapAsk', 'swapWord', 'listen'][turns % 3] : ['swapWord', 'dialog', 'swapWord', 'recall'][turns % 4];
    t = add(kind, it, partsFor(kind, it, ctx));
    count.set(it.id, seen + 1); pos.set(it.id, segs.length); turns++; since++;
  }
  if (!chain) t = add('cue', null, [data.cues.end, pause(.5)]);
  return { segs, total: t };
}
// 끝내 누르지 않은(weak) 낱말은 횟수를 올리지 않고, 어렵다고 한 낱말은 줄인다
export function markSwap(progress, id, day, { weak = false, hard = false } = {}) {
  const p = (progress.swap ??= {})[id] ??= { n: 0, born: day };
  p.n = hard ? Math.max(0, p.n - 2) : p.n + (weak ? 0 : 1); p.last = day;
}

// 오늘 할 바꿔 말하기: 하던 틀을 이어서, 없으면 처음 열린 틀. 열린 틀을 모두 익혔으면 섞어 말하기
export function swapFocus(data, progress) {
  const rec = progress.swap || {}, last = s => Math.max(-1, ...s.items.map(i => rec[i.id]?.last ?? -1));
  const open = data.swaps.map((s, n) => ({ s, n })).filter(({ s, n }) => swapUnlocked(data, progress, n) && !swapFirm(s, rec));
  const doing = open.filter(({ s }) => last(s) >= 0).sort((a, b) => last(b.s) - last(a.s) || b.n - a.n)[0];
  const later = open.filter(({ n }) => n >= SWAP_FREE).at(-1);
  return (doing || later || open[0])?.n ?? 'mix';
}

// 찾기: 한국어 뜻, 한글 소리, 병음(성조 없이도), 한자로 찾는다
const plain = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[\s.,?!~·…？！，。'‘’]/g, '');
// 최근 찾은 말: 새것이 앞, 같은 말은 한 번만
export const RECENT = 8;
export function addRecent(list, query) {
  const q = query.trim().replace(/\s+/g, ' ').replace(/[ㄱ-ㅎㅏ-ㅣ]+$/, '').trim().slice(0, 30);
  return q ? [q, ...(list || []).filter(x => plain(x) !== plain(q))].slice(0, RECENT) : list || [];
}
export function searchItems(items, query) {
  const q = plain(query).replace(/[ㄱ-ㅎㅏ-ㅣ]+$/, '');   // 아직 덜 친 글자는 빼고 찾는다
  if (!q) return [];
  const score = i => { const ko = plain(i.ko);
    if (ko.startsWith(q)) return 0;
    if (ko.includes(q) || (i.word && plain(i.word.ko).includes(q))) return 1;
    return [i.hint.join(''), i.py.join(''), i.zh].some(x => plain(x).includes(q)) ? 2 : plain(i.q.ko).includes(q) ? 3 : 9; };
  const seen = new Set();
  return items.map(i => [score(i), i]).filter(([n, i]) => n < 9 && !seen.has(plain(i.zh)) && seen.add(plain(i.zh))).sort((a, b) => a[0] - b[0]).map(x => x[1]);
}
