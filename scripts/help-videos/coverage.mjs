#!/usr/bin/env node
/**
 * Is every module's every operation taught by a Help video? The same check as Help → Coverage in
 * the app, from the command line.
 *
 *   node coverage.mjs            against the published videos (the API in .env)
 *   node coverage.mjs --lessons  against the lesson scripts in ./lessons, before making them
 *   node coverage.mjs --lang gu  the Gujarati videos (hi for Hindi)
 *
 * Exits 1 when anything is uncovered, so it can gate a release.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const require = createRequire(join(ROOT, "package.json"));
const jiti = require("jiti")(join(ROOT, "src", "lib", "x.ts"), { alias: { "@": join(ROOT, "src") } });
const { HELP_CATALOG } = jiti("./helpCatalog.ts");

for (const line of readFileSync(join(HERE, ".env"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

/** operation id → titles of the videos that teach it */
const taught = new Map();
/** --lang gu|hi checks the Gujarati / Hindi videos; English by default. */
const LANG = process.argv.includes("--lang") ? process.argv[process.argv.indexOf("--lang") + 1] : "en";
const add = (id, title) => taught.set(id, [...(taught.get(id) ?? []), title]);

if (process.argv.includes("--lessons")) {
  for (const f of readdirSync(join(HERE, "lessons")).filter((f) => f.endsWith(".mjs"))) {
    for (const l of (await import(pathToFileURL(join(HERE, "lessons", f)).href)).default) for (const id of l.covers ?? []) add(id, l.title);
  }
} else {
  const auth = await (
    await fetch(`${process.env.HELP_API}/api/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: process.env.HELP_EMAIL, password: process.env.HELP_PASSWORD }),
    })
  ).json();
  const list = await (await fetch(`${process.env.HELP_API}/api/v1/help/tutorials`, { headers: { Authorization: `Bearer ${auth.accessToken}` } })).json();
  for (const t of list) if (!t.hidden && (t.language ?? "en") === LANG) for (const id of t.covers ?? []) add(id, t.title);
}

const known = new Set(HELP_CATALOG.flatMap((m) => m.operations.map((o) => o.id)));
let total = 0;
let covered = 0;
let modulesDone = 0;
for (const m of HELP_CATALOG) {
  const gaps = m.operations.filter((o) => !taught.has(o.id));
  total += m.operations.length;
  covered += m.operations.length - gaps.length;
  if (!gaps.length) modulesDone++;
  console.log(`${gaps.length ? "✗" : "✓"} ${m.label.padEnd(20)} ${m.operations.length - gaps.length}/${m.operations.length}`);
  for (const g of gaps) console.log(`     missing: ${g.label}  (${g.id})`);
}
const stray = [...taught.keys()].filter((id) => !known.has(id));
if (stray.length) console.log(`\n! Videos point at operations that don't exist: ${stray.join(", ")}`);
console.log(`\n[${LANG}] ${covered}/${total} operations (${Math.round((covered / total) * 100)}%) · ${modulesDone}/${HELP_CATALOG.length} modules complete`);
process.exit(covered === total && !stray.length ? 0 : 1);
