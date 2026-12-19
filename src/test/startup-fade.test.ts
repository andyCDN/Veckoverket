import { existsSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { expect, it } from "vitest";
import { startFade } from "../lib/startup-fade";

const chrome = [chromium.executablePath(), "/usr/bin/google-chrome"].find(path => existsSync(path));

it.skipIf(!chrome)("tonar ut på mobil i båda riktningar och respekterar minskad rörelse", async () => {
  const browser = await chromium.launch({ executablePath: chrome });
  const css = readFileSync("src/components/loading-screen.module.css", "utf8");
  try {
    for (const [width, height, reduce] of [[390,844,false],[844,390,false],[320,740,true]] as const) {
      const page = await browser.newPage({
        viewport: {width, height}, isMobile: true, hasTouch: true,
        reducedMotion: reduce ? "reduce" : "no-preference",
      });
      await page.setContent('<meta name="viewport" content="width=device-width"><style>'+css+'</style><button>Plan</button><div class="overlay leaving" inert></div>');
      await page.addScriptTag({ content: "window.startFade = " + startFade.toString() });
      const result = await page.evaluate(async () => {
        const layer = document.querySelector<HTMLElement>(".overlay")!;
        const samples: number[] = [];
        const finish = () => layer.remove();
        layer.addEventListener("animationend", finish);
        const stop = (window as Window & typeof globalThis & {startFade: typeof startFade}).startFade(layer, finish);
        const clickable = document.elementFromPoint(20,18)?.tagName;
        while (layer.isConnected) {
          samples.push(Number(getComputedStyle(layer).opacity));
          await new Promise(resolve => requestAnimationFrame(resolve));
        }
        stop();
        return {clickable, samples};
      });
      expect(result.clickable).toBe("BUTTON");
      if (reduce) expect(result.samples).toHaveLength(0);
      else {
        expect(result.samples[0]).toBe(1);
        expect(result.samples.some(value => value > 0 && value < 1)).toBe(true);
        expect(result.samples.at(-1)).toBeLessThan(0.25);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
}, 20000);
