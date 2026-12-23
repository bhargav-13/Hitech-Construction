#!/usr/bin/env node
/**
 * Makes Help Center tutorial videos from the lesson scripts in ./lessons, and publishes them.
 *
 *   node make.mjs procurement            every lesson of one module
 *   node make.mjs procurement/rfq        one lesson
 *   node make.mjs --all                  every lesson
 *   add --no-upload to only build the MP4 (out/<slug>.mp4) without publishing it
 *   add --lang gu (or hi) for Gujarati / Hindi narration from lessons/i18n/<lang>.mjs; the captions
 *   on screen stay in English, as subtitles
 *
 * For each lesson: every scene's narration is spoken (edge-tts, Microsoft neural voices), the app is
 * driven in Chromium and recorded (Playwright) with each scene held for as long as its narration,
 * captions and a pointer drawn over the page; ffmpeg lays the voice under the picture; a branded
 * thumbnail is rendered; then the video is uploaded to the Help library and its tutorial created or
 * replaced (matched by module + title), with chapters, transcript and the operations it covers.
 *
 * Runs against the LOCAL app and API (see .env). Nothing here is part of the app build.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "out");
const WORK = join(HERE, "work");
const W = 1280;
const H = 720;

// ------------------------------------------------------------------ config

function loadEnv() {
  const p = join(HERE, ".env");
  if (!existsSync(p)) throw new Error("Missing scripts/help-videos/.env (HELP_API, HELP_APP, HELP_EMAIL, HELP_PASSWORD).");
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
loadEnv();
const API = process.env.HELP_API;
/** A full ffmpeg build (winget install Gyan.FFmpeg); HELP_FFMPEG in .env, else ffmpeg on PATH. */
const ffmpegPath = process.env.HELP_FFMPEG || "ffmpeg";
const APP = process.env.HELP_APP;
const VOICES = { en: process.env.HELP_VOICE || "en-IN-NeerjaNeural", gu: "gu-IN-DhwaniNeural", hi: "hi-IN-SwaraNeural" };

const args = process.argv.slice(2);
const upload = !args.includes("--no-upload");
const lang = args.includes("--lang") ? args[args.indexOf("--lang") + 1] : "en";
const picks = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--lang");
const LANG_NAME = { en: "English", gu: "ગુજરાતી", hi: "हिन्दी" };
if (!VOICES[lang]) throw new Error(`--lang must be one of ${Object.keys(VOICES).join(", ")}`);
/** Translated narration: { outro, lessons: { "<module>/<slug>": { intro, scenes: [...], outro? } } } */
const I18N = lang === "en" ? null : (await import(pathToFileURL(join(HERE, "lessons", "i18n", `${lang}.mjs`)).href)).default;
const FOOT = (lesson) => (lang === "en" ? lesson.moduleLabel : `${lesson.moduleLabel} · ${LANG_NAME[lang]} audio · English subtitles`);

// ------------------------------------------------------------------ lessons

async function loadLessons() {
  const dir = join(HERE, "lessons");
  const out = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith(".mjs")).sort()) {
    const mod = await import(pathToFileURL(join(dir, f)).href);
    for (const l of mod.default) out.push({ ...l, module: f.replace(/\.mjs$/, "") });
  }
  return out;
}

// ------------------------------------------------------------------ helpers

function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${(r.stderr || r.stdout || "").slice(-1500)}`);
  return r;
}

/** Seconds of an audio/video file, from ffmpeg's own banner. */
function duration(file) {
  const r = spawnSync(ffmpegPath, ["-hide_banner", "-i", file], { encoding: "utf8" });
  const m = (r.stderr || "").match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  if (!m) throw new Error(`Couldn't read the length of ${file}`);
  return +m[1] * 3600 + +m[2] * 60 + +m[3];
}

function speak(text, file) {
  // The voice service is reached over the internet: retry a dropped connection a few times.
  for (let attempt = 1; ; attempt++) {
    try {
      run("python", ["-m", "edge_tts", "--voice", VOICES[lang] ?? VOICES.en, "--rate", "+0%", "--text", text, "--write-media", file]);
      return duration(file);
    } catch (e) {
      if (attempt >= 5) throw new Error(`Voice-over failed after ${attempt} tries: ${e.message.split("\n").slice(-2).join(" ")}`);
      console.warn(`   ! voice-over failed, retrying in ${attempt * 15}s`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, attempt * 15000);
    }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Open a screen and wait until the app has really drawn it (not the "Loading…" splash). */
async function open(page, url) {
  await page.goto(APP + url, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page
    .waitForFunction(() => !!document.querySelector("main") && !/Loading\.{0,3}|…$/.test(document.body.innerText.trim().slice(0, 40)) && document.body.innerText.trim().length > 60, null, { timeout: 90000, polling: 300 })
    .catch(() => {});
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

async function login() {
  const r = await fetch(`${API}/api/v1/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.HELP_EMAIL, password: process.env.HELP_PASSWORD }),
  });
  if (!r.ok) throw new Error(`Sign-in to ${API} failed (${r.status}).`);
  return r.json();
}

// ------------------------------------------------------------------ on-page overlay

/** Captions, a pointer and a highlight ring, drawn by the page itself so they land in the recording. */
const OVERLAY = `
(() => {
  if (window.__help) return;
  const css = document.createElement('style');
  css.textContent = \`
    #__help_cap{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);max-width:78%;z-index:2147483647;
      background:rgba(15,23,42,.88);color:#fff;font:500 19px/1.45 system-ui,Segoe UI,sans-serif;padding:10px 18px;border-radius:12px;
      box-shadow:0 8px 30px rgba(0,0,0,.3);text-align:center;transition:opacity .25s}
    #__help_ptr{position:fixed;z-index:2147483647;width:26px;height:26px;margin:-4px 0 0 -4px;pointer-events:none;
      transition:left .6s cubic-bezier(.2,.8,.2,1),top .6s cubic-bezier(.2,.8,.2,1)}
    #__help_ring{position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #06b6d4;border-radius:10px;
      box-shadow:0 0 0 9999px rgba(15,23,42,.28),0 0 18px rgba(6,182,212,.8);transition:all .45s ease;opacity:0}
    .__help_click{position:fixed;z-index:2147483647;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;
      border:3px solid #06b6d4;pointer-events:none;animation:__hc .6s ease-out forwards}
    @keyframes __hc{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
    nextjs-portal,[data-nextjs-toast],[data-next-badge-root]{display:none!important}\`;
  document.documentElement.appendChild(css);
  const cap = document.createElement('div'); cap.id='__help_cap'; cap.style.opacity='0';
  const ptr = document.createElement('div'); ptr.id='__help_ptr';
  ptr.innerHTML='<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2l16 9-7 2-3 7z" fill="#0f172a" stroke="#fff" stroke-width="1.6"/></svg>';
  ptr.style.left='640px'; ptr.style.top='360px';
  const ring = document.createElement('div'); ring.id='__help_ring';
  const add = () => { for (const el of [ring, cap, ptr]) if (!el.isConnected) document.body.appendChild(el); };
  add(); new MutationObserver(add).observe(document.documentElement, {childList:true, subtree:true});
  window.__help = {
    caption(t){ cap.textContent=t; cap.style.opacity=t?'1':'0'; },
    move(x,y){ ptr.style.left=x+'px'; ptr.style.top=y+'px'; },
    click(x,y){ const c=document.createElement('div'); c.className='__help_click'; c.style.left=x+'px'; c.style.top=y+'px'; document.body.appendChild(c); setTimeout(()=>c.remove(),700); },
    ring(r){ if(!r){ ring.style.opacity='0'; return; } Object.assign(ring.style,{left:(r.x-6)+'px',top:(r.y-6)+'px',width:(r.width+12)+'px',height:(r.height+12)+'px',opacity:'1'}); },
  };
})();`;

// ------------------------------------------------------------------ driving the app

/** Find an element by what a person sees: a button, link, tab or label with this text. */
async function locate(page, target) {
  if (typeof target === "object" && target.css) return page.locator(target.css).first();
  const name = typeof target === "object" ? target.text : target;
  const exact = typeof target === "object" && target.exact;
  // The exact label first ("Reject" the button, not the "Rejected" tab), then a looser match.
  for (const ex of exact ? [true] : [true, false]) {
    for (const role of ["button", "link", "tab", "menuitem", "option", "row", "cell", "heading"]) {
      const l = page.getByRole(role, { name, exact: ex }).first();
      if (await l.count().catch(() => 0)) if (await l.isVisible().catch(() => false)) return l;
    }
  }
  const byLabel = page.getByLabel(name, { exact }).first();
  if ((await byLabel.count().catch(() => 0)) && (await byLabel.isVisible().catch(() => false))) return byLabel;
  const byPh = page.getByPlaceholder(name, { exact }).first();
  if ((await byPh.count().catch(() => 0)) && (await byPh.isVisible().catch(() => false))) return byPh;
  const byText = page.getByText(name, { exact }).first();
  if ((await byText.count().catch(() => 0)) && (await byText.isVisible().catch(() => false))) return byText;
  // Labels carrying a live count ("Awaiting me (5)", "Unbilled material 11") change with the data:
  // try again on the words alone.
  const words = name.replace(/\s*\(?[\d,]+\)?\s*$/, "").trim();
  if (words && words !== name) {
    const re = new RegExp("^\\s*" + words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    for (const role of ["button", "link", "tab"]) {
      const l = page.getByRole(role, { name: re }).first();
      if ((await l.count().catch(() => 0)) && (await l.isVisible().catch(() => false))) return l;
    }
    const t = page.getByText(re).first();
    if ((await t.count().catch(() => 0)) && (await t.isVisible().catch(() => false))) return t;
  }
  return null;
}

async function pointAt(page, loc, { ring = true } = {}) {
  await loc.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
  const box = await loc.boundingBox().catch(() => null);
  if (!box) return null;
  const x = box.x + Math.min(box.width / 2, 60);
  const y = box.y + box.height / 2;
  await page.evaluate(([x, y, b, r]) => { window.__help?.move(x, y); window.__help?.ring(r ? b : null); }, [x, y, box, ring]);
  await sleep(650);
  return { x, y };
}

/** One step of a scene. Unknown targets are skipped with a warning, so one renamed button doesn't stop a video. */
async function act(page, step, warn) {
  const [kind, value] = Object.entries(step)[0];
  if (kind === "wait") return sleep(value);
  if (kind === "scroll") {
    await page.mouse.wheel(0, value);
    return sleep(700);
  }
  if (kind === "press") {
    await page.keyboard.press(value);
    return sleep(500);
  }
  if (kind === "goto") {
    await open(page, value);
    await page.evaluate(OVERLAY).catch(() => {});
    return sleep(600);
  }
  if (kind === "unring") return page.evaluate(() => window.__help?.ring(null));
  const target = kind === "type" ? value.into : value;
  const loc = await locate(page, target);
  if (!loc) {
    warn(`${kind} → couldn't find “${typeof target === "object" ? target.text ?? target.css : target}”`);
    return;
  }
  const at = await pointAt(page, loc, { ring: kind === "show" || kind === "type" });
  if (kind === "show" || kind === "hover") {
    if (kind === "hover") await loc.hover().catch(() => {});
    return;
  }
  if (kind === "click") {
    if (at) await page.evaluate(([x, y]) => window.__help?.click(x, y), [at.x, at.y]);
    await page.evaluate(() => window.__help?.ring(null));
    await loc.click({ timeout: 5000 }).catch((e) => warn(`click “${target}” failed: ${e.message.split("\n")[0]}`));
    await page.waitForLoadState("networkidle", { timeout: 8000 }).catch(() => {});
    return sleep(700);
  }
  if (kind === "type") {
    await loc.click({ timeout: 4000 }).catch(() => {});
    await loc.pressSequentially(value.text, { delay: 55 }).catch((e) => warn(`type failed: ${e.message.split("\n")[0]}`));
    return sleep(400);
  }
  warn(`unknown step ${kind}`);
}

// ------------------------------------------------------------------ title cards

function card({ kicker, title, subtitle, foot }) {
  return `<!doctype html><html><body style="margin:0;width:${W}px;height:${H}px;overflow:hidden;font-family:Segoe UI,system-ui,sans-serif;
  background:linear-gradient(135deg,#0f172a 0%,#0b2a4a 55%,#155e75 100%);color:#fff;display:flex;align-items:center">
  <div style="position:absolute;inset:0;opacity:.12;background-image:linear-gradient(rgba(255,255,255,.6) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.6) 1px,transparent 1px);background-size:40px 40px"></div>
  <div style="position:relative;padding:0 96px;max-width:1000px">
    <div style="display:inline-block;background:rgba(6,182,212,.22);color:#a5f3fc;font-weight:700;letter-spacing:.14em;font-size:15px;padding:6px 14px;border-radius:999px;text-transform:uppercase">${esc(kicker)}</div>
    <div style="font-size:58px;font-weight:800;line-height:1.08;margin-top:22px">${esc(title)}</div>
    ${subtitle ? `<div style="font-size:24px;color:#cbd5e1;margin-top:16px;line-height:1.4">${esc(subtitle)}</div>` : ""}
    ${foot ? `<div style="font-size:17px;color:#94a3b8;margin-top:40px">${esc(foot)}</div>` : ""}
  </div>
  <div style="position:absolute;right:56px;bottom:40px;font-weight:800;font-size:22px;letter-spacing:.02em;color:#e2e8f0">Hi-Tech <span style="color:#22d3ee">ERP</span> · Help Center</div>
  </body></html>`;
}

// ------------------------------------------------------------------ one lesson

async function make(lesson, browser, auth) {
  const slug = `${lesson.module}-${lesson.slug}${lang === "en" ? "" : "-" + lang}`;
  const dir = join(WORK, slug);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const warnings = [];
  const warn = (m) => {
    warnings.push(m);
    console.warn(`   ! ${m}`);
  };

  // scenesText is what is shown (English subtitles); voice is what is spoken (the chosen language).
  const scenesText = lesson.scenes.map((s) => s.say);
  const enIntro = lesson.intro ?? `${lesson.title}. ${lesson.subtitle ?? ""}`.trim();
  const enOutro = lesson.outro ?? "That's it. You'll find this video, and the written steps, any time under Help.";
  let voice = { intro: enIntro, scenes: scenesText, outro: enOutro };
  if (lang !== "en") {
    const tr = I18N.lessons[`${lesson.module}/${lesson.slug}`];
    if (!tr || tr.scenes?.length !== scenesText.length) throw new Error(`No ${LANG_NAME[lang]} narration for ${lesson.module}/${lesson.slug} in lessons/i18n/${lang}.mjs (it needs ${scenesText.length} scenes).`);
    voice = { intro: tr.intro, scenes: tr.scenes, outro: tr.outro ?? I18N.outro };
  }
  const intro = voice.intro;
  const outroText = voice.outro;
  console.log(`▶ ${slug}: speaking ${scenesText.length + 2} parts`);
  const introSec = speak(intro, join(dir, "intro.mp3"));
  const sceneSec = voice.scenes.map((t, i) => speak(t, join(dir, `s${i}.mp3`)));
  const outroSec = speak(outroText, join(dir, "outro.mp3"));

  console.log(`  warming up screens`);
  const warm = await browser.newContext({ viewport: { width: W, height: H } });
  await warm.addInitScript(([a, r]) => { localStorage.setItem("hitech_access_token", a); localStorage.setItem("hitech_refresh_token", r); }, [auth.accessToken, auth.refreshToken]);
  const wp = await warm.newPage();
  for (const u of new Set(lesson.scenes.flatMap((s) => [s.url, ...(s.do ?? []).map((d) => d.goto)]).filter(Boolean))) await open(wp, u);
  await warm.close();

  console.log(`  recording`);
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir, size: { width: W, height: H } }, deviceScaleFactor: 1 });
  await ctx.addInitScript(
    ([a, r, u, overlay]) => {
      localStorage.setItem("hitech_access_token", a);
      localStorage.setItem("hitech_refresh_token", r);
      if (u != null) localStorage.setItem("hitech_session_user", String(u));
      localStorage.setItem("hitech_onboarding_seen", "1");
      document.addEventListener("DOMContentLoaded", () => eval(overlay));
    },
    [auth.accessToken, auth.refreshToken, auth.user?.id ?? null, OVERLAY],
  );
  const page = await ctx.newPage();
  const t0 = Date.now();
  const marks = []; // [startSec, audioFile]
  const segs = []; // [fromSec, toSec, audioFile] — the parts of the recording that are kept; waiting is cut out

  // Intro card.
  await page.setContent(card({ kicker: lesson.kicker ?? "Tutorial", title: lesson.title, subtitle: lesson.subtitle, foot: FOOT(lesson) }));
  marks.push([(Date.now() - t0) / 1000, "intro.mp3"]);
  await sleep(introSec * 1000 + 700);
  segs.push([marks[0][0], (Date.now() - t0) / 1000, "intro.mp3"]);

  const chapters = [];
  let lastUrl = null;
  for (let i = 0; i < lesson.scenes.length; i++) {
    const s = lesson.scenes[i];
    if (s.url && s.url !== lastUrl) {
      await open(page, s.url);
      if (new URL(page.url()).pathname.startsWith("/login")) throw new Error(`Landed on the sign-in page at ${s.url} — the session was lost.`);
      await page.evaluate(OVERLAY);
      await sleep(900);
      lastUrl = s.url;
    }
    await page.evaluate(OVERLAY).catch(() => {});
    const start = (Date.now() - t0) / 1000;
    const keptSoFar = segs.reduce((a, [f, t]) => a + (t - f), 0);
    chapters.push({ at: Math.round(keptSoFar), title: s.chapter ?? scenesText[i].split(/[.:—]/)[0].slice(0, 70) });
    marks.push([start, `s${i}.mp3`]);
    await page.evaluate((t) => window.__help?.caption(t), scenesText[i]);
    const steps = s.do ?? [];
    const per = steps.length ? Math.max(0, (sceneSec[i] * 1000 - 400) / (steps.length + 1)) : 0;
    const began = Date.now();
    for (const step of steps) {
      await act(page, step, warn);
      await sleep(Math.min(per, 2500));
      await page.evaluate(OVERLAY).catch(() => {});
      await page.evaluate((t) => window.__help?.caption(t), scenesText[i]).catch(() => {});
    }
    const left = sceneSec[i] * 1000 + 600 - (Date.now() - began);
    if (left > 0) await sleep(left);
    segs.push([start, (Date.now() - t0) / 1000, `s${i}.mp3`]);
    await page.evaluate(() => { window.__help?.caption(""); window.__help?.ring(null); }).catch(() => {});
    if (s.after) for (const step of s.after) await act(page, step, warn);
  }

  // Outro card.
  await page.setContent(card({ kicker: "You're ready", title: lesson.title, subtitle: "Watch again any time from Help → Video Tutorials.", foot: FOOT(lesson) }));
  const outroAt = (Date.now() - t0) / 1000 + 0.3;
  await sleep(outroSec * 1000 + 1200);
  segs.push([outroAt, (Date.now() - t0) / 1000 - 0.1, "outro.mp3"]);
  const video = page.video();
  await ctx.close();
  const raw = await video.path();

  console.log(`  joining voice and picture (${segs.length} parts)`);
  // Keep only the narrated parts: every page load and wait between them is cut out.
  const inputs = ["-i", raw];
  const filters = [];
  segs.forEach(([from, to, file], k) => {
    inputs.push("-i", join(dir, file));
    const len = (to - from).toFixed(3);
    filters.push(`[0:v]trim=start=${from.toFixed(3)}:end=${to.toFixed(3)},setpts=PTS-STARTPTS,fps=25[v${k}]`);
    filters.push(`[${k + 1}:a]aresample=44100,aformat=channel_layouts=mono,apad,atrim=0:${len},asetpts=PTS-STARTPTS[a${k}]`);
  });
  filters.push(`${segs.map((_, k) => `[v${k}][a${k}]`).join("")}concat=n=${segs.length}:v=1:a=1[vout][aout]`);
  const mp4 = join(OUT, `${slug}.mp4`);
  run(ffmpegPath, [
    "-y", ...inputs,
    "-filter_complex", filters.join(";"),
    "-map", "[vout]", "-map", "[aout]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
    "-c:a", "aac", "-b:a", "128k",
    mp4,
  ]);

  console.log(`  thumbnail`);
  const thumb = join(OUT, `${slug}.jpg`);
  const tp = await browser.newPage({ viewport: { width: W, height: H } });
  await tp.setContent(card({ kicker: lesson.kicker ?? "Tutorial", title: lesson.title, subtitle: lesson.subtitle }));
  await tp.screenshot({ path: thumb, type: "jpeg", quality: 85 });
  await tp.close();

  const result = {
    slug,
    mp4,
    thumb,
    durationSec: Math.round(duration(mp4)),
    chapters,
    transcript: lang === "en"
      ? [intro, ...scenesText, outroText].join("\n\n")
      : [intro, ...voice.scenes, outroText].map((t, i) => (i > 0 && i <= scenesText.length ? `${t}\n(${scenesText[i - 1]})` : t)).join("\n\n"),
    warnings,
  };
  writeFileSync(join(dir, "result.json"), JSON.stringify(result, null, 2));
  console.log(`  ✓ ${mp4} (${result.durationSec}s)${warnings.length ? `, ${warnings.length} warning(s)` : ""}`);
  return result;
}

// ------------------------------------------------------------------ publishing

async function api(auth, path, init = {}) {
  const r = await fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${auth.accessToken}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  if (!r.ok) throw new Error(`${init.method ?? "GET"} ${path} → ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.status === 204 ? null : r.json();
}

async function uploadFile(auth, file, contentType) {
  const size = statSync(file).size;
  const name = file.split(/[\\/]/).pop();
  const init = await api(auth, "/api/v1/files/init", {
    method: "POST",
    body: JSON.stringify({ projectId: null, parentId: null, name, size, contentType, sourceModule: "HELP", sourceId: 0, sourceLabel: "Help video" }),
  });
  if (init.mode === "MULTIPART") throw new Error("Multipart uploads aren't handled here; keep videos under the multipart size.");
  const url = /^https?:/.test(init.uploadUrl) ? init.uploadUrl : API + init.uploadUrl;
  const put = await fetch(url, { method: "PUT", headers: { "Content-Type": contentType }, body: readFileSync(file) });
  if (!put.ok) throw new Error(`Upload of ${name} failed (${put.status}).`);
  const node = await api(auth, `/api/v1/files/${init.fileId}/complete`, { method: "POST", body: JSON.stringify({ uploadId: null, etags: null }) });
  return node.fileId ?? init.fileId;
}

async function publish(lesson, res, auth, existing) {
  const videoFileId = await uploadFile(auth, res.mp4, "video/mp4");
  const thumbFileId = await uploadFile(auth, res.thumb, "image/jpeg");
  const body = {
    topicKey: lesson.topicKey ?? lesson.module,
    kind: "TUTORIAL",
    title: lesson.title,
    subtitle: lesson.subtitle ?? "",
    language: lang,
    videoFileId,
    thumbFileId,
    durationSec: res.durationSec,
    chapters: JSON.stringify(res.chapters),
    transcript: res.transcript,
    covers: lesson.covers ?? [],
    generated: true,
    hidden: false,
  };
  const same = existing.find((t) => t.topicKey === body.topicKey && t.title === body.title && t.language === lang);
  const saved = same
    ? await api(auth, `/api/v1/help/tutorials/${same.id}`, { method: "PUT", body: JSON.stringify(body) })
    : await api(auth, "/api/v1/help/tutorials", { method: "POST", body: JSON.stringify(body) });
  if (!same) existing.push(saved);
  console.log(`  ↑ published as tutorial #${saved.id}${same ? " (replaced)" : ""}`);
  return saved;
}

// ------------------------------------------------------------------ main

const lessons = await loadLessons();
const chosen = args.includes("--all")
  ? lessons
  : lessons.filter((l) => picks.some((p) => p === l.module || p === `${l.module}/${l.slug}`));
if (!chosen.length) {
  console.log("Lessons:\n" + lessons.map((l) => `  ${l.module}/${l.slug} — ${l.title}`).join("\n"));
  process.exit(picks.length ? 1 : 0);
}

const existing = upload ? await api(await login(), "/api/v1/help/tutorials") : [];
const browser = await chromium.launch();
const report = [];
try {
  for (const lesson of chosen) {
    try {
      // A fresh sign-in per video: access tokens last 30 minutes, a full run takes hours.
      const auth = await login();
      const res = await make(lesson, browser, auth);
      if (upload) await publish(lesson, res, auth, existing);
      report.push({ lesson: `${lesson.module}/${lesson.slug}`, ok: true, seconds: res.durationSec, warnings: res.warnings });
    } catch (e) {
      console.error(`  ✗ ${lesson.module}/${lesson.slug}: ${e.message}`);
      report.push({ lesson: `${lesson.module}/${lesson.slug}`, ok: false, error: e.message });
    }
  }
} finally {
  await browser.close();
}
writeFileSync(join(OUT, `report-${Date.now()}.json`), JSON.stringify(report, null, 2));
const bad = report.filter((r) => !r.ok);
console.log(`\nDone: ${report.length - bad.length} made, ${bad.length} failed.`);
process.exit(bad.length ? 1 : 0);
