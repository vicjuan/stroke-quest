import { chromium } from "playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
const dir = process.argv[2];
const files = readdirSync(dir)
  .filter((file) => file.endsWith(".png"))
  .sort();
const order =
  files.length === 11
    ? "一二三三四四五五六六七"
    : "一一二二三三四四四五五六六七七";
assert.equal(files.length, order.length);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ offline: true });
  await page.goto(pathToFileURL(resolve("release/Stroke-Quest.html")).href);
  await page.click('a[href="#scan"]');
  for (const [index, file] of files.entries()) {
    await page.setInputFiles("#photo", resolve(dir, file));
    await page.waitForFunction(
      () => !document.querySelector("#status").textContent.includes("正在"),
      null,
      { timeout: 5000 },
    );
    const text = await page.locator("#results").innerText();
    console.log(file, text.slice(0, 37));
    assert.ok(text.startsWith("第" + order[index] + "課"));
    assert.ok(text.includes("未讀到筆跡"));
    await page.click("#clear");
  }
} finally {
  await browser.close();
}
