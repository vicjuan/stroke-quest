import ScanWorker from "./worker?worker&inline";
import "./style.css";
import {
  createIcons,
  NotebookPen,
  ScanLine,
  CircleHelp,
  BookOpen,
  Printer,
  ChevronRight,
  ChevronLeft,
  Maximize2,
  Camera,
  Image as ImageIcon,
  X,
} from "lucide";
import { draw, lessons, numeral, pages } from "./paper";
import type { Point, Result } from "./vision";
import { N, readingWidth } from "./score";
createIcons({
  icons: {
    NotebookPen,
    ScanLine,
    CircleHelp,
    BookOpen,
    Printer,
    ChevronRight,
    ChevronLeft,
    Maximize2,
    Camera,
    Image: ImageIcon,
    X,
  },
});
const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
const button = (id: string) => el<HTMLButtonElement>("#" + id);
const dialog = el<HTMLDialogElement>("dialog");
function modal(html: string) {
  el("#content").innerHTML = html;
  dialog.showModal();
  dialog.scrollTop = 0;
}
button("close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  const box = dialog.getBoundingClientRect();
  if (
    e.target === dialog &&
    (e.clientX < box.left ||
      e.clientX > box.right ||
      e.clientY < box.top ||
      e.clientY > box.bottom)
  )
    dialog.close();
};
button("help").onclick = () =>
  modal(`<h2>使用說明</h2>
<h3>1　選課並列印</h3><p>選擇課次後按「列印習字單」。使用 A4 直式、縮放 100%、無邊界，關閉頁首頁尾。列印視窗也能另存 PDF。每頁最多 6 欄，一次列印整課所有頁面。</p>
<h3>2　描一格，寫一格</h3><p>從最右欄開始，由上往下寫，再往左換欄。先看頂端的黑色範字和右側的直式注音，接著描寫灰色的漢字和注音，再到下一組空格自己寫。請保留紙張四角的黑方塊與底部識別碼。</p>
<h3>3　每頁分開拍照評分</h3><p>每欄第 3、5、7、9、11 格的漢字和注音分開評分，兩項平均各占一半。只有一項讀到筆跡時，只顯示該項成績。注音會比對符號與聲調的位置和形狀。分數是筆跡和範字的相似程度，無法確認筆順或字是否寫對。未讀到的格子不列入平均，若筆跡太淡請重拍。照片和分數不會儲存。</p>
<p class="note">範字採用中華民國教育部「教育部標準楷書」4.0 原始字型，依 <a href="https://creativecommons.org/licenses/by-nd/3.0/tw/" target="_blank" rel="noopener">CC BY-ND 3.0 台灣</a> 授權使用。</p>`);
function route() {
  const scan = location.hash === "#scan";
  el("#make").hidden = scan;
  el("#scan").hidden = !scan;
  document
    .querySelectorAll("nav a")
    .forEach((a) =>
      a.classList.toggle(
        "active",
        a.getAttribute("href") === (scan ? "#scan" : "#make"),
      ),
    );
}
window.onhashchange = () => {
  route();
  window.scrollTo(0, 0);
};
route();
let selected = 1,
  index = 0,
  ready = false;
const lessonButtons = lessons.map((l) => {
  const b = document.createElement("button");
  b.innerHTML = `<span>第${numeral[l.number]}課</span><strong>${l.title}</strong><small>${l.characters.length} 字</small><em></em>`;
  b.onclick = () => {
    selected = l.number;
    index = 0;
    render();
  };
  el("#lessons").append(b);
  return b;
});
function sheets() {
  return pages.filter((p) => p.lesson.number === selected);
}
function render() {
  const list = sheets();
  lessonButtons.forEach((b, i) =>
    b.setAttribute("aria-pressed", String(i + 1 === selected)),
  );
  button("prev").disabled = !index;
  button("next").disabled = index === list.length - 1;
  el("#counter").textContent = index + 1 + " / " + list.length;
  button("zoom").disabled = !ready;
  if (!ready) return;
  const canvases = list.map(draw);
  el("#printout").replaceChildren(...canvases);
  const preview = draw(list[index]);
  preview.setAttribute("aria-label", list[index].chars.join("、"));
  el("#paper").replaceChildren(preview);
}
button("prev").onclick = () => {
  index--;
  render();
};
button("next").onclick = () => {
  index++;
  render();
};
button("zoom").onclick = () => {
  modal('<div id="large"></div>');
  el("#large").append(draw(sheets()[index]));
};
button("print").onclick = () => window.print();
render();
document.fonts
  .load("32px EduKai", "起")
  .then((fonts) => {
    if (!fonts.length) throw Error();
    ready = true;
    render();
    button("print").disabled = false;
  })
  .catch(() => (el("#paper").textContent = "無法載入楷書字型，請重新整理。"));

const input = el<HTMLInputElement>("#photo"),
  status = el("#status"),
  results = el("#results");
const photo = el<HTMLCanvasElement>("#manual canvas"),
  ctx = photo.getContext("2d")!;
let original: ImageData | undefined,
  points: Point[] = [],
  worker: Worker | undefined,
  request = 0;
function reset() {
  request++;
  worker?.terminate();
  worker = undefined;
  original = undefined;
  points = [];
  photo.width = 1;
  status.textContent = "";
  results.replaceChildren();
  el("#upload").hidden = false;
  el("#manual").hidden = true;
  button("clear").hidden = true;
}
button("clear").onclick = reset;
button("file").onclick = () => {
  input.removeAttribute("capture");
  input.click();
};
button("camera").onclick = () => {
  input.setAttribute("capture", "environment");
  input.click();
};
input.onchange = async () => {
  const file = input.files?.[0];
  if (!file) return;
  input.value = "";
  reset();
  const job = request;
  el("#upload").hidden = true;
  button("clear").hidden = false;
  status.textContent = "正在讀取照片…";
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (job !== request) return;
    const scale = Math.min(1, 2200 / Math.max(img.width, img.height));
    photo.width = img.width * scale;
    photo.height = img.height * scale;
    ctx.drawImage(img, 0, 0, photo.width, photo.height);
    original = ctx.getImageData(0, 0, photo.width, photo.height);
    run();
  } catch {
    if (job === request)
      status.textContent = "無法讀取這張照片，請改用 JPG 或 PNG。";
  } finally {
    URL.revokeObjectURL(url);
  }
};
function run() {
  el("#manual").hidden = true;
  status.textContent = "正在定位方格、比對筆跡…";
  const task = new ScanWorker();
  worker = task;
  task.onmessage = ({ data }: { data: Result | null }) => {
    if (task !== worker) return;
    task.terminate();
    if (data) {
      status.textContent = "";
      show(data);
      return;
    }
    const retry = points.length === 4;
    points = [];
    manual();
    if (retry) status.prepend("仍無法讀取，請確認識別碼清晰或重拍。");
  };
  task.onerror = () => {
    if (task === worker) status.textContent = "處理失敗，請重新選取照片。";
  };
  task.postMessage({
    image: original,
    points: points.length ? points : undefined,
  });
}
function manual() {
  el("#manual").hidden = false;
  ctx.putImageData(original!, 0, 0);
  for (const [x, y] of points) {
    ctx.beginPath();
    ctx.arc(x, y, photo.width * 0.013, 0, Math.PI * 2);
    ctx.strokeStyle = "#ff583d";
    ctx.lineWidth = photo.width * 0.004;
    ctx.stroke();
  }
  button("undo").disabled = !points.length;
  status.textContent =
    "請依紙張正向，點選「" +
    ["左上", "右上", "右下", "左下"][points.length] +
    "」黑方塊中心（" +
    (points.length + 1) +
    "/4）";
}
button("undo").onclick = () => {
  points.pop();
  manual();
};
photo.onclick = (e) => {
  const box = photo.getBoundingClientRect();
  points.push([
    ((e.clientX - box.left) * photo.width) / box.width,
    ((e.clientY - box.top) * photo.height) / box.height,
  ]);
  if (points.length === 4) run();
  else manual();
};
function tile(ink: Uint8Array, ref?: Uint8Array, narrow = false) {
  const c = document.createElement("canvas");
  c.height = N;
  c.width = narrow ? readingWidth : N;
  const pen = c.getContext("2d")!;
  ink.forEach((v, i) => {
    if (!v && !ref?.[i]) return;
    pen.fillStyle = v ? (ref?.[i] ? "#172f32" : "#087867") : "#ef9b36";
    pen.fillRect((i % N) - (N - c.width) / 2, Math.floor(i / N), 1, 1);
  });
  return c;
}
function show({ page, rows }: Result) {
  const cells = rows.flatMap((r) => r.cells);
  const hasReading = !!rows[0].readingRef;
  function summary(values: (number | null)[]) {
    const scored = values.filter((v) => v !== null);
    return {
      n: scored.length,
      avg: scored.length
        ? scored.reduce((a, b) => a + b, 0) / scored.length
        : null,
    };
  }
  const chinese = summary(cells.map((c) => c.score));
  const phonetic = summary(cells.map((c) => c.zhuyin?.score ?? null));
  const total = summary([chinese.avg, phonetic.avg]);
  const display = (v: number | null) =>
    v === null ? "—" : Math.round(v) + " 分";
  const caption =
    total.n === 2
      ? "漢字與注音各占 50%"
      : total.n === 1
        ? chinese.n
          ? "僅漢字"
          : "僅注音"
        : "";
  results.innerHTML = `<h2>第${numeral[page.lesson.number]}課　${page.lesson.title}　（${page.index + 1}/${page.count}）</h2>
 <b class="total">${total.n ? display(total.avg) : "未讀到筆跡"}</b>
 <div>${caption}</div><div class="subjects"></div>
 <p>「—」表示未讀到清楚筆跡，不列入平均。<br>點選格子查看疊圖。相似度僅供參考，無法判定正誤或筆順。</p>
 <div class="row"><span>範例</span>${rows[0].cells.map((_, i) => `<span>第 ${3 + i * 2} 格</span>`).join("")}</div><div id="details"></div>`;
  results.style.setProperty("--attempts", String(rows[0].cells.length));
  const tabs = el(".subjects");
  function tab(name: string, stat: typeof chinese, reading: boolean) {
    const btn = document.createElement("button");
    btn.innerHTML = `<strong>${name}　${display(stat.avg)}</strong><small>已評 ${stat.n} / ${cells.length} 格</small>`;
    tabs.append(btn);
    btn.onclick = () => {
      for (const item of tabs.children)
        item.setAttribute("aria-pressed", String(item === btn));
      const details = el("#details");
      details.replaceChildren();
      for (const row of rows) {
        const ref = reading ? row.readingRef! : row.ref;
        const line = document.createElement("div");
        line.className = reading ? "row phonetic" : "row";
        const label = document.createElement("span");
        label.textContent = row.char;
        if (reading) label.append(tile(ref, undefined, true));
        line.append(label);
        row.cells.forEach((cell, i) => {
          const { ink, score, tip } = reading ? cell.zhuyin! : cell;
          const b = document.createElement("button");
          b.append(
            tile(ink, undefined, reading),
            score === null ? "—" : String(score),
          );
          const title = `「${row.char}」第 ${3 + i * 2} 格 · ${reading ? row.reading : name} · ${score === null ? "未計分" : display(score)}`;
          b.setAttribute("aria-label", title);
          b.onclick = () => {
            modal(
              `<h2>${title}</h2><div class="compare ${reading ? "narrow" : ""}"></div><p>橘色是範例，綠色是手寫，深色是重疊處。</p><h3>${tip}</h3>`,
            );
            el(".compare").append(tile(ink, ref, reading));
          };
          line.append(b);
        });
        details.append(line);
      }
    };
    return btn;
  }
  const han = tab("漢字", chinese, false);
  const sound = hasReading ? tab("注音", phonetic, true) : null;
  (sound && !chinese.n && phonetic.n ? sound : han).click();
}
