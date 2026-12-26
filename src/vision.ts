import { code, markers, layouts, origin } from "./paper";
import { grade, gradeReading, mask, N, readingWidth } from "./score";
export type Point = [number, number];
type Project = (x: number, y: number) => Point;

// Map the unit square onto a quadrilateral, then scale from paper millimetres.
export function projection([a, b, c, d]: Point[]): Project {
  const [u, v] = [b[0] - c[0], b[1] - c[1]],
    [s, t] = [d[0] - c[0], d[1] - c[1]];
  const dx = a[0] - b[0] + c[0] - d[0],
    dy = a[1] - b[1] + c[1] - d[1];
  const g = (dx * t - dy * s) / (u * t - v * s),
    h = (dy * u - dx * v) / (u * t - v * s);
  return (mmX, mmY) => {
    const x = (mmX - markers[0][0]) / 190,
      y = (mmY - markers[0][1]) / 277;
    const w = 1 + g * x + h * y;
    return [0, 1].map(
      (i) => (a[i] * (1 - x - y) + b[i] * x * (1 + g) + d[i] * y * (1 + h)) / w,
    ) as Point;
  };
}
type Sample = (x: number, y: number) => number;
// Connected black regions, filtered by fill ratio, aspect and physical size.
function candidates(gray: Uint8Array, w: number, h: number, threshold: number) {
  const seen = new Uint8Array(gray.length),
    queue = new Int32Array(gray.length);
  const result: Point[] = [];
  for (let i = 0; i < gray.length; i++) {
    if (seen[i] || gray[i] > threshold) continue;
    let n = 1,
      x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0,
      sx = 0,
      sy = 0;
    queue[0] = i;
    seen[i] = 1;
    for (let k = 0; k < n; k++) {
      const p = queue[k],
        x = p % w,
        y = Math.floor(p / w);
      sx += x;
      sy += y;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (gray[q] <= threshold && !seen[q]) {
          queue[n++] = q;
          seen[q] = 1;
        }
      }
    }
    const a = x1 - x0 + 1,
      b = y1 - y0 + 1;
    if (
      n > gray.length * 0.000065 &&
      n < gray.length * 0.002 &&
      a / b > 0.45 &&
      a / b < 2.2 &&
      n / (a * b) > 0.43
    )
      result.push([sx / n, sy / n]);
  }
  return result;
}
// A bowed sheet can move the footer independently of its corner markers.
// Require an exact known code, including the complementary bits, on each scan.
function decode(map: Project, sample: Sample) {
  for (const dy of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
    const y = 287 + dy;
    const black = (x: number) =>
      sample(...map(x, y)) <
      0.65 * Math.max(sample(...map(x, y - 4)), sample(...map(x, y + 4)));
    if (!black(82.25)) continue;
    let bits = "";
    for (let i = 0; i < 15; i++) {
      const x = 82.25 + i * 3.25;
      bits +=
        [-0.5, 0, 0.5].filter((d) => black(x + d)).length >= 2 ? "1" : "0";
    }
    const layout = layouts.find((l) => bits.startsWith(l.sync));
    if (!layout) continue;
    const id = layout.pages.findIndex((_, i) => code(i, layout) === bits);
    if (id >= 0) return { layout, page: layout.pages[id] };
  }
}

// Measure the contrast of long printed rules, not individual strokes.
// Search in paper coordinates after perspective correction.
function peak(radius: number, contrast: (d: number) => number) {
  let offset = 0,
    strength = 0;
  for (let i = -radius; i <= radius; i++) {
    const d = i / 10;
    const value = contrast(d) - Math.abs(d) * 0.012;
    if (value > strength) {
      strength = value;
      offset = d;
    }
  }
  return { offset, strength };
}
function alignColumn(
  map: Project,
  sample: Sample,
  x: number,
  y: number,
  size: number,
  step: number,
) {
  const at = (u: number, v: number) => sample(...map(u, v));
  const contrast = (line: number, a: number, b: number) =>
    Math.max(0, 1 - line / Math.max(1, (a + b) / 2));
  const edges = Array.from({ length: 12 }, (_, j) => {
    const base = y + j * size;
    return peak(45, (d) => {
      let sum = 0;
      for (let k = 1; k < step; k++) {
        const u = x + k,
          v = base + d;
        sum += contrast(at(u, v), at(u, v - 0.75), at(u, v + 0.75));
      }
      return sum / (step - 1);
    });
  });
  const shifts = Array.from({ length: 11 }, (_, j) =>
    peak(22, (d) => {
      let sum = 0;
      for (const rule of [0, size, step]) {
        const u = x + rule + d;
        for (let k = 3; k < size - 2; k++) {
          const v = y + size * j + k;
          sum += contrast(at(u, v), at(u - 0.65, v), at(u + 0.65, v));
        }
      }
      return sum / (3 * (size - 5));
    }),
  );
  const valid =
    edges.filter((e) => e.strength > 0.14).length >= 7 &&
    shifts.filter((e) => e.strength > 0.12).length >= 6;
  function local(slot: number, u: number, v: number) {
    const t = (v - y) / size - slot;
    const dy = edges[slot].offset * (1 - t) + edges[slot + 1].offset * t;
    return map(u + shifts[slot].offset, v + dy);
  }
  return { valid, local };
}
function identify(points: Point[], sample: Sample) {
  const map = projection(points);
  const decoded = decode(map, sample);
  if (!decoded) return;
  const { layout, page } = decoded;
  if (layout.vertical) {
    const columns = page.chars.map((_, i) => {
      const { x, y } = origin(layout, page, i, 0);
      return alignColumn(map, sample, x, y, layout.size, layout.step);
    });
    if (columns.every((c) => c.valid)) return { map, page, layout, columns };
    return;
  }
  // Check grid alignment as well as the code.
  const { x, y } = origin(layout, page, 0, 0);
  let hits = 0;
  for (let i = 0; i <= 7; i++) {
    const sampleOffset = (d: number) =>
      sample(...map(x + i * layout.step + d, y + 5));
    if ([-0.35, 0, 0.35].some((d) => sampleOffset(d) < sampleOffset(2) * 0.88))
      hits++;
  }
  if (hits >= 4) return { map, page, layout, columns: null };
}
function locate(gray: Uint8Array, w: number, h: number, sample: Sample) {
  for (const threshold of [85, 135, 55]) {
    const points = candidates(gray, w, h, threshold);
    if (points.length < 4) continue;
    const tried = new Set<string>();
    // Find extrema in rotated frames to allow landscape and tilted photos.
    for (let i = 0; i < 18; i++) {
      const angle = (i * Math.PI) / 36;
      const corners = markers.map((_, j) => {
        const a = angle + (j * Math.PI) / 2;
        const cost = ([x, y]: Point) => x * Math.cos(a) + y * Math.sin(a);
        return [...points].sort((a, b) => cost(a) - cost(b)).slice(0, 3);
      });
      for (const a of corners[0])
        for (const b of corners[1])
          for (const c of corners[2])
            for (const d of corners[3]) {
              const quad = [a, b, c, d];
              const area = quad.reduce(
                (sum, [x, y], i) =>
                  sum + x * quad[(i + 1) % 4][1] - y * quad[(i + 1) % 4][0],
                0,
              );
              if (area < w * h * 0.32) continue;
              for (let j = 0; j < 4; j++) {
                const key = quad.join(",");
                if (tried.has(key)) {
                  quad.push(quad.shift()!);
                  continue;
                }
                tried.add(key);
                const found = identify(quad, sample);
                if (found) return found;
                quad.push(quad.shift()!);
              }
            }
    }
  }
}
export function analyze(image: ImageData, manual?: Point[]) {
  const { width: w, height: h, data } = image;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++)
    gray[i] = (data[i * 4] + 2 * data[i * 4 + 1] + data[i * 4 + 2]) / 4;
  const sample: Sample = (x, y) =>
    x < 0 || y < 0 || x > w - 1 || y > h - 1
      ? 255
      : gray[Math.round(y) * w + Math.round(x)];
  // Snap imprecise taps to nearby printed squares before decoding.
  function fromTaps(taps: Point[]) {
    for (const threshold of [85, 135, 55]) {
      const centers = candidates(gray, w, h, threshold);
      const snapped = taps.map(([x, y]) => {
        let best = Math.min(w, h) * 0.045;
        let target: Point = [x, y];
        for (const p of centers) {
          const distance = Math.hypot(x - p[0], y - p[1]);
          if (distance < best) {
            target = p;
            best = distance;
          }
        }
        return target;
      });
      const found = identify(snapped, sample);
      if (found) return found;
    }
    return identify(taps, sample);
  }
  const found = manual ? fromTaps(manual) : locate(gray, w, h, sample);
  if (!found) return null;
  const { page, map, layout, columns } = found;
  const { size, step } = layout;
  function read(character: number, slot: number, reading = false) {
    // Keep the physical aspect ratio. Pad the narrow strip to the shared N × N mask.
    const project: Project = columns
      ? (u, v) => columns[character].local(slot, u, v)
      : map;
    const width = reading ? readingWidth : N;
    const pad = (N - width) / 2;
    const { x: base, y: top } = origin(layout, page, character, slot);
    const start = base + (reading ? size : 0);
    const margin = reading ? 2 : 0;
    const pixels = new Uint8Array(N * N).fill(255);
    for (let y = 0; y < N; y++)
      for (let x = margin; x < width - margin; x++) {
        const u = start + ((reading ? step - size : size) * (x + 0.5)) / width,
          v = top + (size * (y + 0.5)) / N;
        pixels[y * N + x + pad] =
          (sample(...project(u - 0.07, v)) +
            sample(...project(u + 0.07, v)) +
            sample(...project(u, v + 0.1))) /
          3;
      }
    return mask(pixels, reading);
  }
  const rows = page.chars.map((char, r) => {
    const ref = read(r, 0);
    const readingRef = step > size ? read(r, 0, true) : null;
    const readings: Record<string, string | undefined> = page.lesson.zhuyin;
    const reading = readings[char]!;
    return {
      char,
      ref,
      readingRef,
      reading,
      cells: layout.attempts.map((col) => {
        const ink = read(r, col);
        const phonetic = readingRef ? read(r, col, true) : null;
        return {
          ink,
          ...grade(ref, ink),
          zhuyin:
            phonetic && readingRef
              ? {
                  ink: phonetic,
                  ...gradeReading(readingRef, phonetic, reading),
                }
              : null,
        };
      }),
    };
  });
  if (rows.some((r) => r.ref.reduce((a, b) => a + b, 0) < 50)) return null;
  return { page, rows };
}
export type Result = NonNullable<ReturnType<typeof analyze>>;
