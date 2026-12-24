import book from "../data/hanlin-mandarin-1-1.json";
export const lessons = book.lessons;
export const numeral = "〇一二三四五六七";
export const markers = [
  [10, 10],
  [200, 10],
  [200, 287],
  [10, 287],
];
function paginate(capacity: number) {
  return lessons.flatMap((lesson) => {
    const total = lesson.characters.length;
    const count = Math.ceil(total / capacity);
    const boundary = (i: number) =>
      i * Math.floor(total / count) + Math.min(i, total % count);
    return Array.from({ length: count }, (_, index) => ({
      lesson,
      count,
      index,
      chars: lesson.characters.slice(boundary(index), boundary(index + 1)),
    }));
  });
}
export const pages = paginate(6);
const horizontal = paginate(10);
export type Page = (typeof pages)[number];
const current = {
  sync: "111",
  size: 22,
  step: 30,
  top: 29,
  vertical: true,
  pages,
  attempts: [2, 4, 6, 8, 10],
};
export const layouts = [
  {
    sync: "11010",
    size: 25,
    step: 25,
    top: 26,
    vertical: false,
    pages: horizontal,
    attempts: [2, 4, 6],
  },
  {
    sync: "10110",
    size: 20,
    step: 27,
    top: 26,
    vertical: false,
    pages: horizontal,
    attempts: [2, 4, 6],
  },
  current,
];
type Layout = (typeof layouts)[number];
// Both printing and camera sampling use the same physical coordinates in mm.
export function origin(
  layout: Layout,
  page: Page,
  character: number,
  slot: number,
) {
  if (layout.vertical)
    return {
      x: 90 + 16 * (page.chars.length - 1 - 2 * character),
      y: layout.top + layout.size * slot,
    };
  return {
    x: (210 - 7 * layout.step) / 2 + slot * layout.step,
    y: layout.top + 25 * character,
  };
}
// Keep the 15-bit strip and legacy four-bit page numbers.
export function code(id: number, layout: Layout = current) {
  const width = layout.vertical ? 6 : 4;
  if (id < 0 || id + 1 >= 2 ** width) throw Error("頁碼超出識別碼範圍");
  const bits = (id + 1).toString(2).padStart(width, "0");
  return (
    layout.sync +
    bits +
    [...bits].map((b) => 1 - Number(b)).join("") +
    (layout.vertical ? "" : "01")
  );
}
function drawReading(
  c: CanvasRenderingContext2D,
  reading: string,
  x: number,
  mid: number,
) {
  const symbols = reading.replace(/[˙ˊˇˋ]/g, "");
  const start = mid - (symbols.length - 1) * 2.65;
  c.save();
  c.font = "5px EduKai";
  for (let i = 0; i < symbols.length; i++) {
    const m = c.measureText(symbols[i]);
    c.fillText(
      symbols[i],
      x + 2.6 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
      start +
        5.3 * i +
        (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
    );
  }
  c.beginPath();
  if (reading.startsWith("˙")) {
    c.arc(x + 2.6, start - 3.25, 0.47, 0, 2 * Math.PI);
    c.fill();
  } else if (symbols !== reading) {
    const tone = reading.at(-1);
    const y = start + 5.3 * (symbols.length - 1) - 1.35;
    c.setLineDash([]);
    c.lineWidth = 0.4;
    c.lineJoin = "round";
    c.lineCap = "round";
    c.strokeStyle = c.fillStyle;
    c.moveTo(x + 4.9, y + (tone === "ˊ" ? 0.75 : -0.75));
    if (tone === "ˇ") c.lineTo(x + 5.55, y + 0.75);
    c.lineTo(x + 6.2, y + (tone === "ˋ" ? 0.75 : -0.75));
    c.stroke();
  }
  c.restore();
}
export function draw(page: Page) {
  const { size, step } = current;
  const readings: Record<string, string | undefined> = page.lesson.zhuyin;
  const canvas = document.createElement("canvas");
  canvas.width = 210 * 8;
  canvas.height = 297 * 8;
  const c = canvas.getContext("2d")!;
  c.scale(8, 8);
  c.fillStyle = "white";
  c.fillRect(0, 0, 210, 297);
  c.fillStyle = "black";
  for (const [x, y] of markers) c.fillRect(x - 3, y - 3, 6, 6);
  for (const [i, bit] of [...code(pages.indexOf(page))].entries())
    if (bit === "1") c.fillRect(81 + i * 3.25, 285.5, 2.5, 3);
  const { lesson, count, index, chars } = page;
  c.textBaseline = "middle";
  c.font = "bold 5.6px sans-serif";
  c.fillText("第" + numeral[lesson.number] + "課　" + lesson.title, 17.5, 13);
  c.font = "3.2px sans-serif";
  c.fillStyle = "#525252";
  c.fillText("翰林國語　｜　一年級上學期", 17.5, 20);
  c.fillText("姓名：_________________", 115, 16);
  c.fillText("日期：_________", 163, 16);
  c.fillText("Stroke Quest   ／   國語習字單", 17.5, 287);
  c.textAlign = "right";
  c.fillText("第 " + (index + 1) + " 頁  /  共 " + count + " 頁", 192.5, 287);
  c.textAlign = "center";
  c.font = "18.5px EduKai";
  const slots = 1 + current.attempts.length * 2;
  chars.forEach((char, column) => {
    const { x, y: first } = origin(current, page, column, 0);
    for (let slot = 0; slot < slots; slot++) {
      const { y } = origin(current, page, column, slot);
      if (slot === 0) {
        c.fillStyle = "#f5f5f5";
        c.fillRect(x, y, step, size);
      }
      c.setLineDash([1.1, 0.85]);
      c.strokeStyle = "#bcbcbc";
      c.lineWidth = 0.22;
      c.beginPath();
      c.moveTo(x + size / 2, y);
      c.lineTo(x + size / 2, y + size);
      c.moveTo(x, y + size / 2);
      c.lineTo(x + size, y + size / 2);
      c.stroke();
      if (!slot || slot % 2) {
        c.fillStyle = slot ? "#ccc" : "#111";
        const reading = readings[char];
        if (!reading) throw Error("缺少注音：" + char);
        c.save();
        c.translate(x + size, y + size / 2);
        c.scale((step - size) / 7, size / 20);
        drawReading(c, reading, 0, 0);
        c.restore();
        const m = c.measureText(char);
        c.fillText(
          char,
          x +
            size / 2 +
            (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
          y +
            size / 2 +
            (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
        );
      }
    }
    c.setLineDash([]);
    c.lineWidth = 0.32;
    c.strokeStyle = "#686868";
    c.strokeRect(x, first, step, slots * size);
    c.beginPath();
    for (let i = 1; i < slots; i++) {
      c.moveTo(x, first + i * size);
      c.lineTo(x + step, first + i * size);
    }
    c.stroke();
    c.beginPath();
    c.lineWidth = 0.22;
    c.strokeStyle = "#999";
    c.moveTo(x + size, first);
    c.lineTo(x + size, first + slots * size);
    c.stroke();
  });
  return canvas;
}
