export const N = 96;
// Estimate paper brightness locally, exclude borders and suppress pale guides.
export function mask(pixels: Uint8Array, reading = false) {
  const out = new Uint8Array(N * N);
  // Keep edge fragments of curved grid lines out of the character bounds.
  const inset = reading ? 3 : 5;
  const edge = reading ? (N - readingWidth) / 2 + 2 : inset;
  for (let y = inset; y < N - inset; y++)
    for (let x = edge; x < N - edge; x++) {
      const i = y * N + x;
      let bg = 0;
      for (let r = -3; r <= 3; r++)
        for (let c = -3; c <= 3; c++) {
          const u = x + 2 * c,
            v = y + 2 * r;
          if (u >= edge && v >= inset && u < N - edge && v < N - inset)
            bg = Math.max(bg, pixels[v * N + u]);
        }
      const cross =
        Math.abs(x - N / 2 + 0.5) < 3.5 || Math.abs(y - N / 2 + 0.5) < 3.5;
      if (pixels[i] < bg * (!reading && cross ? 0.68 : 0.8)) out[i] = 1;
    }
  // Drop isolated specks.
  return out.map(
    (v, i) => v && (out[i - 1] || out[i + 1] || out[i - N] || out[i + N] || 0),
  );
}
function features(image: Uint8Array) {
  const points: number[] = [];
  let l = N,
    t = N,
    r = 0,
    b = 0;
  image.forEach((v, i) => {
    if (!v) return;
    points.push(i);
    const x = i % N,
      y = Math.floor(i / N);
    l = Math.min(l, x);
    r = Math.max(r, x);
    t = Math.min(t, y);
    b = Math.max(b, y);
  });
  const cx = (l + r) / 2,
    cy = (t + b) / 2,
    width = r - l + 1,
    height = b - t + 1;
  const scale = 80 / Math.max(width, height, 1);
  const norm = new Set<number>(),
    bins = new Float32Array(16);
  for (const i of points) {
    const u = Math.round(((i % N) - cx) * scale + 48),
      v = Math.round((Math.floor(i / N) - cy) * scale + 48);
    norm.add(v * N + u);
    bins[Math.floor(v / 24) * 4 + Math.floor(u / 24)] += 1 / points.length;
  }
  return { norm, bins, cx, cy, width, height, count: points.length };
}
// Bidirectional chamfer distance tolerates differences in stroke thickness.
function distance(a: Set<number>, b: Set<number>) {
  const d = new Float32Array(N * N).fill(N);
  for (const i of b) d[i] = 0;
  for (const step of [1, -1]) {
    for (
      let i = step === 1 ? N + 1 : N * N - N - 2;
      i > N && i < N * N - N - 1;
      i += step
    ) {
      d[i] = Math.min(
        d[i],
        1 + d[i - step],
        1 + d[i - step * N],
        1.414 + d[i - step * (N + 1)],
        1.414 + d[i - step * (N - 1)],
      );
    }
  }
  let sum = 0;
  for (const i of a) sum += Math.min(d[i], 14);
  return sum / a.size;
}
export function grade(reference: Uint8Array, image: Uint8Array) {
  const a = features(reference),
    b = features(image);
  if (b.count < 22 || Math.max(b.width, b.height) < 12)
    return { score: null, tip: "沒有讀到清楚的筆跡" };
  const dx = b.cx - a.cx,
    dy = b.cy - a.cy;
  const shift = Math.hypot(dx, dy);
  const size = (b.width + b.height) / (a.width + a.height);
  const structure = a.bins.reduce((s, v, i) => s + Math.abs(v - b.bins[i]), 0);
  const gap = (distance(a.norm, b.norm) + distance(b.norm, a.norm)) / 2;
  const loss =
    Math.min(60, gap * 10) +
    Math.min(15, structure * 17) +
    Math.min(12, Math.abs(1 - size) * 36) +
    Math.min(13, shift * 0.95);
  const direction =
    Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "左" : "右") : dy > 0 ? "上" : "下";
  const tip =
    shift > 7
      ? "試著往" + direction + "移一點"
      : size < 0.8
        ? "再寫大一點"
        : size > 1.16
          ? "試著寫小一點"
          : gap > 2.6
            ? "對照範字，看看筆畫的位置"
            : structure > 0.5
              ? "留意各部分的大小和間距"
              : "和範字很接近，繼續保持！";
  return { score: Math.round(100 - loss), tip };
}

// 7 mm pronunciation column alongside a 20 mm square.
export const readingWidth = 34;
export function gradeReading(
  ref: Uint8Array,
  ink: Uint8Array,
  reading: string,
) {
  const neutral = reading.startsWith("˙");
  const marked = /[ˊˇˋ]$/.test(reading);
  const count = reading.replace(/[˙ˊˇˋ]/g, "").length;
  const dotBottom = N / 2 - ((count - 1) * 2.65 * N) / 20 - (2.1 * N) / 20;
  // Compare the main symbols separately so a missing tone cannot rescale the syllable.
  function split(image: Uint8Array) {
    const body = new Uint8Array(N * N),
      tone = new Set<number>();
    image.forEach((v, i) => {
      if (!v) return;
      const x = i % N,
        y = Math.floor(i / N);
      if ((neutral && y < dotBottom) || (!neutral && x >= N / 2 + 6))
        tone.add(i);
      else body[i] = 1;
    });
    return { body, tone };
  }
  const a = split(ref),
    b = split(ink);
  const unreadable = { score: null, tip: "沒有讀到清楚的注音筆跡" };
  const target = features(a.body),
    written = features(b.body);
  if (
    target.count < 10 ||
    written.count < 10 ||
    Math.max(written.width, written.height) < 7
  )
    return unreadable;
  const base = grade(a.body, b.body);
  if (base.score === null) return unreadable;
  let penalty = 0,
    tip = base.tip.replaceAll("範字", "範例注音");
  if (marked || neutral) {
    if (a.tone.size < 3)
      return { score: null, tip: "範例聲調不清楚，請重新拍照" };
    if (b.tone.size < 3) {
      penalty = 20;
      tip = neutral
        ? "看看上方的輕聲點有沒有寫清楚。"
        : "看看右側的聲調有沒有寫清楚。";
    } else {
      const gap = (distance(a.tone, b.tone) + distance(b.tone, a.tone)) / 2;
      penalty = Math.min(20, Math.round(Math.max(0, gap - 0.5) * 6));
      if (penalty >= 6)
        tip = neutral
          ? "對照範例，看看輕聲點的位置。"
          : "對照範例，看看聲調的方向和位置。";
    }
  } else if (b.tone.size > a.tone.size + 10) {
    penalty = 12;
    tip = "第一聲不用標調，看看右側有沒有多出的筆跡。";
  }
  return { score: Math.max(0, base.score - penalty), tip };
}
