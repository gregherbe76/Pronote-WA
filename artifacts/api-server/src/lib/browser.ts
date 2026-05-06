import puppeteer, { type Browser, type Page } from "puppeteer-core";
import { logger } from "./logger";

import { execSync } from "child_process";

function findChromium(): string {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  try {
    return execSync("which chromium", { encoding: "utf-8" }).trim();
  } catch {
    try {
      return execSync("which chromium-browser", { encoding: "utf-8" }).trim();
    } catch {
      return "/nix/store/qa9cnw4v5xkxyip6mb9kxqfq1z4x2dx1-chromium-138.0.7204.100/bin/chromium";
    }
  }
}

const CHROMIUM_PATH = findChromium();

let browserInstance: Browser | null = null;

export async function getBrowser(): Promise<Browser> {
  if (browserInstance && browserInstance.connected) {
    return browserInstance;
  }

  const launchOpts = {
    executablePath: CHROMIUM_PATH,
    headless: true,
    timeout: 90000,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--disable-software-rasterizer",
    ],
  };

  let lastErr: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      logger.info({ attempt }, "Launching headless Chromium");
      browserInstance = await puppeteer.launch(launchOpts);
      browserInstance.on("disconnected", () => {
        logger.info("Browser disconnected");
        browserInstance = null;
      });
      return browserInstance;
    } catch (err) {
      lastErr = err;
      logger.warn({ err, attempt }, "Chromium launch failed, retrying");
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw lastErr;
}

export async function closeBrowser(): Promise<void> {
  if (browserInstance) {
    await browserInstance.close();
    browserInstance = null;
  }
}

export async function createPage(): Promise<Page> {
  const browser = await getBrowser();
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setUserAgent(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
  );
  return page;
}

interface StepConfig {
  url?: string;
  selector?: string;
  value?: string;
  duration?: number;
  waitFor?: string;
  format?: string;
  variable?: string;
  platform?: string;
  recipient?: string;
  template?: string;
  accountId?: string;
  chatId?: string;
  description?: string;
  [key: string]: unknown;
}

export async function executeNavigate(
  page: Page,
  config: StepConfig,
): Promise<Record<string, unknown>> {
  const url = config.url;
  if (!url) throw new Error("Navigate step requires a url");
  await page.goto(url, { waitUntil: "networkidle2", timeout: 90000 });
  const title = await page.title();
  return { message: `Navigated to ${url}`, title, url };
}

export async function executeType(
  page: Page,
  config: StepConfig,
  context: Record<string, string>,
): Promise<Record<string, unknown>> {
  const selector = config.selector;
  if (!selector) throw new Error("Type step requires a selector");

  const value = config.value ?? "";

  await page.waitForSelector(selector, { timeout: 10000 });
  await page.click(selector, { count: 3 });
  await page.type(selector, value, { delay: 50 });
  return { message: `Typed into ${selector}`, selector };
}

export async function executeClick(
  page: Page,
  config: StepConfig,
): Promise<Record<string, unknown>> {
  if (config.script) {
    const fn = new Function(`return (${config.script})`)();
    const result = await page.evaluate(fn);
    return { message: `Clicked via script`, result };
  }

  const selector = config.selector;
  if (!selector) throw new Error("Click step requires a selector");

  const selectors = selector.split(",").map((s) => s.trim());
  for (const sel of selectors) {
    try {
      await page.waitForSelector(sel, { timeout: 5000 });
      await page.click(sel);
      return { message: `Clicked ${sel}`, selector: sel };
    } catch {
      continue;
    }
  }
  throw new Error(`None of the selectors found: ${selector}`);
}

export async function executeWait(
  page: Page,
  config: StepConfig,
): Promise<Record<string, unknown>> {
  const duration = config.duration ?? 2000;
  const waitFor = config.waitFor;

  if (waitFor) {
    try {
      await page.waitForSelector(waitFor, { timeout: duration + 10000 });
      return { message: `Element ${waitFor} found`, url: page.url() };
    } catch {
      await new Promise((r) => setTimeout(r, duration));
      return { message: `Waited ${duration}ms (selector ${waitFor} not found, continued)`, url: page.url() };
    }
  }

  await new Promise((r) => setTimeout(r, duration));
  return { message: `Waited ${duration}ms`, url: page.url() };
}

export async function waitForNavigation(
  page: Page,
  urlContains: string,
  timeout = 30000,
): Promise<Record<string, unknown>> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (page.url().includes(urlContains)) {
      await new Promise((r) => setTimeout(r, 3000));
      return { message: `Page URL contains "${urlContains}"`, url: page.url() };
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return { message: `Timeout waiting for URL containing "${urlContains}"`, url: page.url() };
}

export async function executeExtract(
  page: Page,
  config: StepConfig,
  context: Record<string, string>,
): Promise<Record<string, unknown>> {
  const selector = config.selector;
  const variable = config.variable;
  const format = config.format ?? "text";
  const script = config.script as string | undefined;

  let extracted = "";

  if (script) {
    const fn = new Function("return " + script)();
    extracted = await page.evaluate(fn);
    if (typeof extracted !== "string") {
      extracted = JSON.stringify(extracted);
    }
  } else if (selector) {
    const selectors = selector.split(",").map((s) => s.trim());
    for (const sel of selectors) {
      try {
        await page.waitForSelector(sel, { timeout: 5000 });
        if (format === "html") {
          extracted = await page.$eval(sel, (el) => el.innerHTML);
        } else {
          extracted = await page.$eval(sel, (el) => el.textContent?.trim() ?? "");
        }
        if (extracted) break;
      } catch {
        continue;
      }
    }
  }

  if (!extracted) {
    extracted = await page.evaluate(`
      (() => {
        const main = document.querySelector("main, .main, #main, .content, .container");
        return main ? main.textContent?.trim() ?? "" : document.body.textContent?.trim() ?? "";
      })()
    `) as string;
    if (extracted.length > 2000) {
      extracted = extracted.substring(0, 2000) + "...";
    }
  }

  if (variable && extracted) {
    context[variable] = extracted;
  }

  return {
    message: `Extracted ${extracted.length} chars from ${script ? "script" : selector ?? "page"}`,
    variable,
    preview: extracted.substring(0, 500),
  };
}

export async function executeScreenshot(
  page: Page,
): Promise<Record<string, unknown>> {
  const screenshot = await page.screenshot({ encoding: "base64", type: "jpeg", quality: 60 });
  return { message: "Screenshot captured", screenshotBase64: screenshot };
}
