import { chromium } from "playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL(resolve("release/Stroke-Quest.html")).href);
  await page.waitForSelector("#print:enabled", { timeout: 6000 });
  await page.evaluate(() => {
    const batch = document.createDocumentFragment();
    for (const button of document.querySelectorAll("#lessons button")) {
      button.click();
      batch.append(...document.querySelectorAll("#printout canvas"));
    }
    document.querySelector("#printout").append(batch);
  });
  const pdf = await page.pdf({
    preferCSSPageSize: true,
    path: "release/hanlin-1-1.pdf",
  });
  if (pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length !== 15)
    throw Error("Expected 15 pages");
} finally {
  await browser.close();
}
