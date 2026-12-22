#!/usr/bin/env node
/**
 * Opens every screen of the app and writes what is on it — headings, buttons, tabs, fields, table
 * columns — to work/pagemap.json. Lesson scripts are written against this, so they point at buttons
 * that really exist. `node crawl.mjs [/path ...]`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
for (const line of readFileSync(join(HERE, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const { HELP_API: API, HELP_APP: APP } = process.env;

const ROUTES = process.argv.slice(2).length
  ? process.argv.slice(2)
  : JSON.parse(readFileSync(join(HERE, "routes.json"), "utf8"));

const auth = await (
  await fetch(`${API}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.HELP_EMAIL, password: process.env.HELP_PASSWORD }),
  })
).json();

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
await ctx.addInitScript(([a, r]) => {
  localStorage.setItem("hitech_access_token", a);
  localStorage.setItem("hitech_refresh_token", r);
}, [auth.accessToken, auth.refreshToken]);
const page = await ctx.newPage();
page.setDefaultNavigationTimeout(120000);

/** [id] routes: open the list and follow its first matching link. */
async function resolve(route) {
  if (!route.includes("[id]")) return route;
  const base = route.split("/[id]")[0];
  await page.goto(APP + base, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const href = await page.evaluate((b) => {
    const a = [...document.querySelectorAll(`a[href^="${b}/"]`)].map((x) => x.getAttribute("href")).find((h) => /\/\d+|\/[a-z0-9-]{6,}$/i.test(h ?? ""));
    return a ?? null;
  }, base);
  return href ? href + (route.split("[id]")[1] ?? "") : null;
}

const map = existsSync(join(HERE, "work", "pagemap.json")) ? JSON.parse(readFileSync(join(HERE, "work", "pagemap.json"), "utf8")) : {};
for (const route of ROUTES) {
  try {
    const url = await resolve(route);
    if (!url) {
      map[route] = { error: "no record to open" };
      console.log(`- ${route}: no record`);
      continue;
    }
    await page.goto(APP + url, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    map[route] = await page.evaluate(() => {
      const main = document.querySelector("main") ?? document.body;
      const vis = (el) => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      const txt = (el) => (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || "").replace(/\s+/g, " ").trim().slice(0, 60);
      const uniq = (a) => [...new Set(a.filter(Boolean))];
      return {
        url: location.pathname + location.search,
        headings: uniq([...main.querySelectorAll("h1,h2,h3")].filter(vis).map(txt)).slice(0, 25),
        buttons: uniq([...main.querySelectorAll("button,[role=button]")].filter(vis).map(txt)).slice(0, 60),
        tabs: uniq([...main.querySelectorAll("[role=tab]")].filter(vis).map(txt)),
        links: uniq([...main.querySelectorAll("a")].filter(vis).map(txt)).slice(0, 40),
        fields: uniq([...main.querySelectorAll("input,select,textarea")].filter(vis).map((e) => e.getAttribute("aria-label") || e.getAttribute("placeholder") || e.name)).slice(0, 30),
        columns: uniq([...main.querySelectorAll("th")].filter(vis).map(txt)).slice(0, 30),
        sample: main.innerText.replace(/\s+/g, " ").slice(0, 600),
      };
    });
    console.log(`✓ ${route}`);
    mkdirSync(join(HERE, "work"), { recursive: true });
    writeFileSync(join(HERE, "work", "pagemap.json"), JSON.stringify(map, null, 1));
  } catch (e) {
    map[route] = { error: e.message.split("\n")[0] };
    console.log(`✗ ${route}: ${e.message.split("\n")[0]}`);
  }
}
await browser.close();
mkdirSync(join(HERE, "work"), { recursive: true });
writeFileSync(join(HERE, "work", "pagemap.json"), JSON.stringify(map, null, 1));
console.log(`Wrote work/pagemap.json (${Object.keys(map).length} screens).`);
