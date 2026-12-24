// Inline the Vite production bundle so the worksheet can also run from file://.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const read = (name) => readFileSync("dist/" + name, "utf8");
const data = (path, type) =>
  "data:" + type + ";base64," + readFileSync("dist/" + path).toString("base64");
let html = read("index.html");
html = html
  .replace(
    /<script [^>]*src="([^"]+)"><\/script>/,
    (_, file) => '<script type="module">' + read(file) + "</script>",
  )
  .replace(/<link rel="stylesheet" [^>]*href="([^"]+)">/, (_, file) => {
    const css = read(file).replace(
      /url\(["']?\.\/([^"')]+\.ttf)["']?\)/,
      (_, font) => "url(" + data("assets/" + font, "font/ttf") + ")",
    );
    return "<style>" + css + "</style>";
  })
  .replace(/\.\/(house|pencil)\.svg/g, (_, name) =>
    data(name + ".svg", "image/svg+xml"),
  );
if (!html.includes("data:font/ttf")) throw Error("Missing embedded font");
mkdirSync("release", { recursive: true });
writeFileSync("release/Stroke-Quest.html", html);
