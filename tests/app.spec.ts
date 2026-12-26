import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#print")).toBeEnabled();
});
test("all 77 characters and print layout", async ({ page }) => {
  await page.locator("#paper canvas").waitFor();
  await page.screenshot({ path: "test-results/home.png", fullPage: true });
  const chars = [];
  for (let i = 0; i < 7; i++) {
    await page.locator("#lessons button").nth(i).click();
    const count = [2, 2, 2, 3, 2, 2, 2][i];
    await expect(page.locator("#printout canvas")).toHaveCount(count);
    for (let j = 0; j < count; j++) {
      if (j) await page.click("#next");
      chars.push(
        ...(await page
          .locator("#paper canvas")
          .getAttribute("aria-label"))!.split("、"),
      );
    }
    if (i === 0 || i === 3) {
      const pdf = await page.pdf({ preferCSSPageSize: true });
      expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length).toBe(
        count,
      );
    }
  }
  expect(new Set(chars).size).toBe(77);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(375);
});
for (const kind of ["clean", "tilt", "empty", "invalid"]) {
  test("photo " + kind, async ({ page }) => {
    if (kind === "tilt") await page.locator("#lessons button").nth(3).click();
    const base64 = await page.evaluate((kind) => {
      const sheet = document.querySelector<HTMLCanvasElement>(
        "#printout canvas:last-child",
      )!;
      const c = sheet.getContext("2d")!;
      c.resetTransform();
      const columns = kind === "tilt" ? 4 : 5;
      if (kind !== "empty") {
        for (let i = 0; i < columns; i++) {
          const x = 720 + 128 * (columns - 1 - 2 * i);
          for (const slot of [2, 4, 6, 8, 10]) {
            c.drawImage(
              sheet,
              x + 6,
              238,
              164,
              164,
              x + 6,
              238 + 176 * slot,
              164,
              164,
            );
            if (kind === "clean")
              c.drawImage(
                sheet,
                x + 179,
                238,
                58,
                164,
                x + 179,
                238 + 176 * slot,
                58,
                164,
              );
          }
        }
      }
      if (kind === "invalid") c.clearRect(0, 0, 1680, 2376);
      if (kind !== "tilt") return sheet.toDataURL().split(",")[1];
      const out = document.createElement("canvas");
      out.width = 1800;
      out.height = 1500;
      const g = out.getContext("2d")!;
      g.fillStyle = "#938277";
      g.fillRect(0, 0, 1800, 1500);
      g.translate(900, 750);
      g.rotate(1.72);
      for (let y = 0; y < 1500; y++) {
        const v = y / 1500,
          ratio = 0.88 + 0.12 * v;
        const sy = (sheet.height * v) / ratio;
        const width = 1060 * ratio;
        g.drawImage(sheet, 0, sy, 1680, 1.8, -width / 2, y - 750, width, 1);
      }
      return out.toDataURL("image/jpeg", 0.85).split(",")[1];
    }, kind);
    await page.click('a[href="#scan"]');
    await page.setInputFiles("#photo", {
      name: "photo.jpg",
      mimeType: "image/jpeg",
      buffer: Buffer.from(base64, "base64"),
    });
    await expect(page.locator("#status")).not.toContainText("正在");
    if (kind === "invalid") {
      await expect(page.locator("#manual")).toBeVisible();
      return;
    }
    if (kind === "empty") {
      await expect(page.locator(".total")).toContainText("未讀到");
      return;
    }
    if (kind === "clean")
      await expect(page.locator("#results")).toContainText("各占 50%");
    await expect(page.locator(".total")).toBeVisible({ timeout: 1500 });
    expect(parseInt(await page.locator(".total").innerText())).toBeGreaterThan(
      87,
    );
    await expect(page.locator(".row button")).toHaveCount(
      kind === "tilt" ? 20 : 25,
    );
    await page.locator(".row button").first().click();
    await expect(page.locator(".compare canvas")).toBeVisible();
    await page.click("#close");
    await page.click("#clear");
    await expect(page.locator("#results")).toBeEmpty();
  });
}
test("manual alignment, pencil-like strokes, unfilled cells and feedback", async ({
  page,
}) => {
  await page.locator("#lessons button").nth(1).click();
  const image = await page.evaluate(() => {
    const canvas =
      document.querySelector<HTMLCanvasElement>("#printout canvas")!;
    const c = canvas.getContext("2d")!;
    c.resetTransform();
    // Remove one marker to force fallback and draw the three strokes of 大.
    c.fillStyle = "white";
    c.fillRect(45, 45, 70, 70);
    c.translate(1232, 584);
    c.scale(0.88, 0.88);
    c.translate(-540, -208);
    c.strokeStyle = "#808080";
    c.lineWidth = 5;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(568, 284);
    c.lineTo(705, 281);
    c.moveTo(640, 232);
    c.quadraticCurveTo(637, 347, 564, 380);
    c.moveTo(638, 289);
    c.quadraticCurveTo(660, 350, 712, 379);
    c.stroke();
    // A deliberately different shape in the next writing cell.
    c.resetTransform();
    c.strokeRect(1255, 960, 125, 125);
    return canvas.toDataURL("image/jpeg", 0.92).split(",")[1];
  });
  await page.click('a[href="#scan"]');
  await page.setInputFiles("#photo", {
    name: "test.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(image, "base64"),
  });
  const target = page.locator("#manual canvas");
  await expect(target).toBeVisible();
  const { width, height } = (await target.boundingBox())!;
  for (const [x, y] of [
    [10, 10],
    [200, 10],
    [200, 287],
    [10, 287],
  ]) {
    await target.click({
      position: { x: (width * x) / 210, y: (height * y) / 297 },
    });
  }
  await expect(page.locator("#results")).toContainText("已評 2 / 25");
  const scores = await page.locator(".row button").allTextContents();
  expect(Number(scores[0])).toBeGreaterThan(Number(scores[1]));
  expect(scores[2]).toBe("—");
});
test("all 77 pronunciations, missing tones, partial and combined scores", async ({
  page,
}) => {
  test.setTimeout(60000);
  let n = 0;
  for (let lesson = 0; lesson < 7; lesson++) {
    await page.click('a[href="#make"]');
    await page.locator("#lessons button").nth(lesson).click();
    const images = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLCanvasElement>("#printout canvas"),
      ).map((sheet, index) => {
        const ctx = sheet.getContext("2d")!;
        ctx.resetTransform();
        const count = document.querySelectorAll("#printout canvas").length;
        const chars = Number(
          document
            .querySelector("#lessons [aria-pressed=true] small")!
            .textContent!.split(" ")[0],
        );
        const rows = Math.floor(chars / count) + Number(index < chars % count);
        for (let r = 0; r < rows; r++) {
          const x = 720 + 128 * (rows - 1 - 2 * r) + 176;
          for (const slot of [2, 4, 8, 10]) {
            ctx.drawImage(
              sheet,
              x + 3,
              238,
              58,
              164,
              x + 3,
              238 + slot * 176,
              58,
              164,
            );
          }
          // Remove the tone in the second attempt only.
          ctx.fillStyle = "white";
          ctx.fillRect(x + 43, 940, 18, 160);
          if (
            chars === 10 &&
            r === 3 &&
            document.querySelector("#lessons [aria-pressed=true] strong")!
              .textContent === "大風吹"
          )
            ctx.fillRect(x + 3, 961, 55, 21);
        }
        return { rows, image: sheet.toDataURL().split(",")[1] };
      }),
    );
    await page.click('a[href="#scan"]');
    for (const { rows, image } of images) {
      await page.setInputFiles("#photo", {
        name: "scan.png",
        mimeType: "image/png",
        buffer: Buffer.from(image, "base64"),
      });
      await expect(page.locator("#results")).toContainText("僅注音");
      await expect(page.locator(".subjects button").first()).toContainText(
        "已評 0 /",
      );
      const labels = await page
        .locator("#details button")
        .evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")!));
      const scores = await page.locator("#details button").allTextContents();
      for (let i = 0; i < rows; i++) {
        expect(Number(scores[i * 5]), labels[i * 5]).toBeGreaterThan(73);
        expect(scores[i * 5 + 2]).toBe("—");
        expect(Number(scores[i * 5 + 4])).toBeGreaterThan(73);
        if (
          image === images[0].image &&
          ((lesson === 0 && i === 0) || (lesson === 1 && i === 3))
        ) {
          expect(Number(scores[i * 5 + 1])).toBeLessThan(
            Number(scores[i * 5]) - 8,
          );
          await page
            .locator("#details button")
            .nth(i * 5 + 1)
            .click();
          await expect(page.locator("dialog h3")).toContainText(
            lesson ? "輕聲" : "聲調",
          );
          await page.click("#close");
        }
        n++;
      }
      await page.click("#clear");
    }
  }
  expect(n).toBe(77);
});

test("curved sheet with displaced footer and only two attempts per column", async ({
  page,
}) => {
  const image = await page.evaluate(() => {
    const sheet =
      document.querySelector<HTMLCanvasElement>("#printout canvas")!;
    const c = sheet.getContext("2d")!;
    c.resetTransform();
    for (let i = 0; i < 5; i++) {
      const x = 1232 - i * 256;
      for (const slot of [2, 4]) {
        c.drawImage(
          sheet,
          x + 6,
          238,
          164,
          164,
          x + 6,
          238 + slot * 176,
          164,
          164,
        );
        c.drawImage(
          sheet,
          x + 179,
          238,
          58,
          164,
          x + 179,
          238 + slot * 176,
          58,
          164,
        );
      }
    }
    // Uneven paper lifts the central footer by 3 mm relative to the corners.
    const out = document.createElement("canvas");
    out.width = sheet.width;
    out.height = sheet.height;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, out.width, out.height);
    for (let x = 0; x < out.width; x++) {
      const bend = Math.sin(((x - 80) * Math.PI) / 1520);
      const dy = 16 * bend;
      ctx.drawImage(
        sheet,
        x,
        0,
        1,
        sheet.height,
        x,
        dy,
        1,
        sheet.height - 42 * bend,
      );
    }
    return out.toDataURL("image/jpeg", 0.85).split(",")[1];
  });
  await page.click('a[href="#scan"]');
  await page.setInputFiles("#photo", {
    name: "bent.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(image, "base64"),
  });
  await expect(page.locator("#results h2")).toContainText("一起走");
  const tabs = page.locator(".subjects button");
  for (let i = 0; i < 2; i++) {
    await expect(tabs.nth(i)).toContainText("已評 10 / 25");
    await tabs.nth(i).click();
    const scores = await page.locator("#details button").allTextContents();
    expect(scores.map((v) => v !== "—")).toEqual(
      Array.from({ length: 25 }, (_, i) => i % 5 < 2),
    );
  }
});

test("both legacy horizontal formats still decode", async ({ page }) => {
  await page.click('a[href="#scan"]');
  for (const annotated of [false, true]) {
    const image = await page.evaluate((annotated) => {
      const canvas = document.createElement("canvas");
      canvas.width = 1680;
      canvas.height = 2376;
      const c = canvas.getContext("2d")!;
      c.scale(8, 8);
      c.fillStyle = "white";
      c.fillRect(0, 0, 210, 297);
      c.fillStyle = "black";
      for (const x of [10, 200])
        for (const y of [10, 287]) c.fillRect(x - 3, y - 3, 6, 6);
      const bits = (annotated ? "10110" : "11010") + "0001111001";
      for (const [i, b] of [...bits].entries())
        if (b === "1") c.fillRect(81 + i * 3.25, 285.5, 2.5, 3);
      const size = annotated ? 20 : 25,
        step = annotated ? 27 : 25,
        left = (210 - 7 * step) / 2;
      c.font = "16px EduKai";
      c.lineWidth = 0.32;
      for (const [i, char] of [..."起走你在左我右和向前"].entries()) {
        const y = 26 + i * 25;
        for (let j = 0; j < 7; j++)
          c.strokeRect(left + j * step, y, step, size);
        c.fillText(char, left + 2, y + 16);
      }
      return canvas.toDataURL().split(",")[1];
    }, annotated);
    await page.setInputFiles("#photo", {
      name: "old.png",
      mimeType: "image/png",
      buffer: Buffer.from(image, "base64"),
    });
    await expect(page.locator("#results h2")).toContainText("一起走　（1/1）");
    await expect(page.locator("#details button")).toHaveCount(30);
    await expect(page.locator(".subjects button")).toHaveCount(
      annotated ? 2 : 1,
    );
    await page.click("#clear");
  }
});
