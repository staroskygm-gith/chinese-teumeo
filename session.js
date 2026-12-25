// 이어폰 세션 구성: 순수 함수만 둔다 (Node 테스트 가능).
export const FRAME_BYTES = 192, FRAME_SEC = 0.024;
export const INTERVALS = [0, 1, 2, 4, 7, 15, 30, 60]; // 단계별 다음 복습까지의 일수

export const localDay = (d = new Date()) =>
  Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
export const framesFor = sec => Math.max(1, Math.round(sec / FRAME_SEC));

const pause = sec => ({ sil: framesFor(sec) });

export function partsFor(kind, it, { dur, cues, pauseScale = 1 }) {
  const turn = (clip, extra) => pause((dur[clip] * 1.2 + extra) * pauseScale);
  if (kind === 'learn') {
    const p = [cues.new, pause(.3), it.k, pause(.6), it.f, pause(.9), it.s, turn(it.s, .8)];
    if (it.chunks.length) {
      p.push(cues.chunk, pause(.3));
      for (const c of it.chunks) p.push(c.c, pause(.4), c.k, pause(.4), c.c, turn(c.c, .8));
    }
    p.push(cues.whole, pause(.3), it.s, turn(it.s, .8), it.f, turn(it.f, .8));
    p.push(cues.you, pause(.3), it.k, pause(.15), 'chime', turn(it.f, 2), it.f, turn(it.f, .6));
    return p;
  }
  if (kind === 'listen')
    return [it.m, turn(it.m, 1.6), it.k, pause(.5), it.f, turn(it.f, .8)];
  return [it.k, pause(.15), 'chime', turn(it.f, 2), it.f, turn(it.f, .7), it.m, turn(it.m, .4)];
}

export const partSec = (p, dur) => typeof p === 'string' ? dur[p] : p.sil * FRAME_SEC;

export function buildPlan(data, progress, { day, minutes = 10, newLimit = 5, pauseScale = 1, lesson = null }) {
  const ctx = { dur: data.dur, cues: data.cues, pauseScale };
  const items = lesson === null ? data.items : data.items.filter(i => i.lesson === lesson);
  const st = id => progress.items[id];
  const known = items.filter(i => st(i.id));
  const due = known.filter(i => st(i.id).due <= day).sort((a, b) => st(a.id).due - st(b.id).due);
  const news = items.filter(i => !st(i.id)).slice(0, Math.max(0, newLimit));
  const target = minutes * 60, segs = [], uses = new Map(), lastPos = new Map();
  const pool = [...known]; let t = 0, pending = [], recalls = 0;

  const push = (kind, item, parts) => {
    const start = t;
    for (const p of parts) t += partSec(p, data.dur);
    segs.push({ kind, item, parts, start, end: t });
  };
  const add = (kind, it) => {
    push(kind, it, partsFor(kind, it, ctx));
    uses.set(it.id, (uses.get(it.id) || 0) + 1); lastPos.set(it.id, segs.length);
    if (kind !== 'learn') recalls++;
  };
  const review = it => add((st(it.id)?.stage || 0) >= 2 && recalls % 3 === 2 ? 'listen' : 'recall', it);

  if (!known.length && !news.length) return { segs, total: 0 };
  push('cue', null, [data.cues.start, pause(.8)]);
  while (t < target) {
    const n = segs.length, last = segs[n - 1];
    const ready = pending.filter(p => p.at <= n && last.item !== p.item).sort((a, b) => a.at - b.at)[0];
    if (ready) { pending = pending.filter(p => p !== ready); add('recall', ready.item); continue; }
    const warm = !due.length || recalls >= 2;            // 복습 두 개로 몸풀기 후 새 표현
    if (news.length && warm && last.kind !== 'learn' && t < target * .75) {
      const it = news.shift(); add('learn', it); pool.push(it);
      for (const gap of [2, 5, 10]) pending.push({ item: it, at: segs.length + gap });
      continue;
    }
    if (due.length) { review(due.shift()); continue; }
    // 남는 시간: 가장 오래전에 나온 표현을, 한 세션에 최대 5번까지
    const filler = pool.filter(i => (uses.get(i.id) || 0) < 5 && (!lastPos.has(i.id) || segs.length - lastPos.get(i.id) >= 2))
      .sort((a, b) => (lastPos.get(a.id) || 0) - (lastPos.get(b.id) || 0) || (st(a.id)?.last || 0) - (st(b.id)?.last || 0))[0];
    if (filler) { review(filler); continue; }
    if (news.length) { const it = news.shift(); add('learn', it); pool.push(it); continue; }
    if (pending.length) { const p = pending.shift(); add('recall', p.item); continue; }
    break;
  }
  push('cue', null, [data.cues.end, pause(.5)]);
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
