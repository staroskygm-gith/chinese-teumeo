// 목소리 높낮이 분석: 순수 함수만 둔다. 모든 계산은 기기 안에서 끝난다.
const RATE = 8000, HOP = 80, WIN = 320, LO = 17, HI = 115;   // 10ms 간격, 40ms 창, 70~470Hz

function to8k(pcm, rate) {
  const k = rate / RATE, out = new Float32Array(Math.floor(pcm.length / k));
  for (let i = 0; i < out.length; i++) {
    const a = Math.floor(i * k), b = Math.max(a + 1, Math.floor((i + 1) * k)); let s = 0;
    for (let j = a; j < b; j++) s += pcm[j];
    out[i] = s / (b - a);
  }
  return out;
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

// → { f: 프레임별 반음 높이(자기 중앙값 기준, 무성음은 null), e: 음량 dB, hz: 중앙 높이 } 또는 null
export function track(pcm, rate) {
  const x = to8k(pcm, rate), n = Math.floor((x.length - WIN - HI) / HOP); if (n < 8) return null;
  const e = [], f = [];
  for (let i = 0; i < n; i++) {
    const o = i * HOP; let p = 0; for (let j = 0; j < WIN; j++) p += x[o + j] ** 2;
    e.push(10 * Math.log10(p / WIN + 1e-10));
    const r = new Float32Array(HI + 1); let best = 0;
    for (let l = LO; l <= HI; l++) {
      let c = 0, m = 0; for (let j = 0; j < WIN; j++) { c += x[o + j] * x[o + j + l]; m += x[o + j + l] ** 2; }
      r[l] = c / Math.sqrt(p * m + 1e-12); if (r[l] > best) best = r[l];
    }
    let l = LO + 1; while (l < HI && !(r[l] >= best * .88 && r[l] >= r[l - 1] && r[l] >= r[l + 1])) l++;
    const d = r[l - 1] - 2 * r[l] + r[l + 1], q = l < HI && d ? l + (r[l - 1] - r[l + 1]) / (2 * d) : l;
    f.push(best > .6 && l < HI ? RATE / q : null);
  }
  const top = Math.max(...e), floor = [...e].sort((a, b) => a - b)[Math.floor(n * .1)];
  const gate = Math.max(top - 28, Math.min(floor + 8, top - 15));
  const on = e.map(v => v > gate); let a = on.indexOf(true), b = on.lastIndexOf(true);
  const v = f.map((h, i) => on[i] ? h : null), hs = v.filter(Boolean); if (hs.length < 6) return null;
  const mid = median(hs);
  let st = v.map(h => { if (!h) return null; let s = 12 * Math.log2(h / mid); if (s > 10) s -= 12; if (s < -13) s += 12; return s; });
  st = st.map((s, i) => { if (s === null) return null; const w = st.slice(Math.max(0, i - 2), i + 3).filter(t => t !== null); return w.length < 3 ? null : median(w); });
  while (a < b && st[a] === null) a++; while (b > a && st[b] === null) b--;
  if (b - a < 6) return null;
  return { f: st.slice(a, b + 1), e: e.slice(a, b + 1).map(v => Math.max(v - top, -40)), hz: mid };
}

// 글자 경계: 고르게 나눈 자리 근처에서 소리가 가장 작아지는 곳
export function bounds(t, n) {
  const L = t.f.length, out = [0];
  for (let k = 1; k < n; k++) {
    const c = L * k / n, w = L / n * .3; let best = Math.round(c), s = Infinity;
    for (let i = Math.ceil(c - w); i <= c + w; i++) {
      const v = t.e[i] + (t.f[i] === null ? -4 : 0) + Math.abs(i - c) / w * 3; if (v < s) { s = v; best = i; }
    }
    out.push(best);
  }
  return [...out, L];
}

// 말하는 속도 차이를 맞춘다: 원음 프레임마다 대응하는 내 프레임들
function align(r, u) {
  const n = r.f.length, m = u.f.length, D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity)); D[0][0] = 0;
  const cost = (i, j) => Math.abs(r.e[i] - u.e[j]) / 10 + ((r.f[i] === null) !== (u.f[j] === null) ? .7 : r.f[i] === null ? 0 : Math.min(Math.abs(r.f[i] - u.f[j]), 6) / 14)
    + Math.abs(i / n - j / m) * 5;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    D[i][j] = cost(i - 1, j - 1) + Math.min(D[i - 1][j - 1], D[i - 1][j] + .15, D[i][j - 1] + .15);
  const map = Array.from({ length: n }, () => []); let i = n, j = m;
  while (i > 0 && j > 0) { map[i - 1].push(j - 1); const a = D[i - 1][j - 1], b = D[i - 1][j], c = D[i][j - 1]; if (a <= b && a <= c) { i--; j--; } else if (b <= c) i--; else j--; }
  return map.map(a => a.reverse());
}
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const PTS = 5;
function points(idx, get, lo, hi) {   // 글자 구간을 5점으로 줄인다
  const out = [];
  for (let k = 0; k < PTS; k++) {
    const c = lo + (hi - lo) * (k + .5) / PTS, w = (hi - lo) / PTS;
    const near = idx.filter(i => Math.abs(i - c) <= w); const use = near.length ? near : [idx.reduce((b, i) => Math.abs(i - c) < Math.abs(b - c) ? i : b)];
    out.push(mean(use.map(get)));
  }
  return out;
}
const dist = (a, b, level) => { const d = a.map((v, i) => v - b[i]), m = level ? 0 : mean(d); return Math.sqrt(mean(d.map(v => (v - m) ** 2))); };
// 1~4성의 전형(원음 목소리의 평소 높이 기준 반음). tools/check_pitch.mjs --fit 으로 구한 값
export const REF_HZ = 241;
export const SHAPES = {"1":[4.2,4.5,4.8,4.9,5.1],"2":[-2.6,-2.8,-2.4,-0.8,1.2],"3":[-2.4,-2.9,-3.1,-2.5,-1.7],"4":[5.1,4.8,3.5,1,-1.2]};
// 원음보다 다른 성조에 이만큼 더 가까우면 fix, 애매하면 near. 맞은 것을 틀렸다고 하지 않는 쪽으로 정했다.
export const MARGIN = { one: 0, oneNear: -1, many: 1.2, manyNear: -.4, floor: 2 };
const TIP = {
  1: { 2: '처음부터 높게 시작해 보세요', 3: '더 높고 평평하게 말해 보세요', 4: '떨어뜨리지 말고 끝까지 높게 유지해 보세요' },
  2: { 1: '낮게 시작해서 끝을 올려 보세요', 3: '끝을 더 올려 보세요', 4: '떨어뜨리지 말고 위로 올려 보세요' },
  3: { 1: '더 낮게 깔아 보세요', 2: '올리지 말고 낮게 깔아 보세요', 4: '처음부터 낮게 시작해 보세요' },
  4: { 1: '높게 시작해서 뚝 떨어뜨려 보세요', 2: '올리지 말고 아래로 떨어뜨려 보세요', 3: '더 높은 데서 시작해 보세요' },
};
// base: 말하는 사람의 평소 높이(Hz). 한 글자짜리는 이것이 있어야 1성과 3성을 구별한다.
export function compare(ref, user, tones, base = null) {
  const map = align(ref, user), cut = bounds(ref, tones.length), n = ref.f.length;
  const mine = map.map(js => { const v = js.map(j => user.f[j]).filter(x => x !== null); return v.length ? mean(v) : null; });
  const both = ref.f.map((v, i) => i).filter(i => ref.f[i] !== null && mine[i] !== null);
  if (both.length < 6) return null;
  const off = 12 * Math.log2(ref.hz / REF_HZ), one = tones.length === 1, level = !one || base !== null;
  // 문장은 평균 높이를 원음에 맞춘다: 전체를 조금 높거나 낮게 말한 것은 괜찮다
  const shift = one && base ? 12 * Math.log2(user.hz / base) - off : mean(both.map(i => ref.f[i])) - mean(both.map(i => mine[i]));
  const me = mine.map(v => v === null ? null : v + shift);
  const syl = tones.map((tone, k) => {
    const len = cut[k + 1] - cut[k], idx = both.filter(i => i >= cut[k] + len * .08 && i < cut[k + 1] - len * .08);
    if (!tone || idx.length < 6) return { tone, state: 'skip' };
    const lo = idx[0], hi = idx.at(-1), r = points(idx, i => ref.f[i] + off, lo, hi), u = points(idx, i => me[i] + off, lo, hi);
    const d = dist(u, r, level); let other = Infinity, as = 0;
    for (const t of [1, 2, 3, 4]) if (t !== tone) { const v = dist(u, SHAPES[t], level); if (v < other) { other = v; as = t; } }
    const bad = d > MARGIN.floor && d > other + (one ? MARGIN.one : MARGIN.many);
    if (!level && tone !== 4) return { tone, state: 'skip' };   // 평소 높이를 모르면 한 글자의 1·2·3성은 판단하지 않는다
    if (bad) return { tone, state: 'fix', as, tip: TIP[tone][as] };
    return { tone, state: d > MARGIN.floor && d > other + (one ? MARGIN.oneNear : MARGIN.manyNear) ? 'near' : 'ok' };
  });
  return { syl, ref: ref.f, me, cut, n };
}
export { points };
