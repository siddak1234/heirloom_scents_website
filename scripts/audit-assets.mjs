/**
 * Every asset on disk is referenced, and every referenced asset is on disk.
 *
 * Fails the build on either direction, so a redesign cannot strand a file in
 * public/ and a component cannot point at a key that no longer exists. Every
 * file in public/ must be in the manifest (npm run media:manifest), and every
 * manifest key must be named somewhere in src/.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const manifest = readFileSync("src/content/media-manifest.ts", "utf8");

/** Keys are the only two-space-indented quoted properties in the generated file. */
function keysIn(block) {
  const section = manifest.split(`export const ${block} = {`)[1]?.split("} as const")[0] ?? "";
  return [...section.matchAll(/^\s{2}"([^"]+)":/gm)].map((m) => m[1]);
}

const imageKeys = keysIn("IMAGES");
const videoKeys = keysIn("VIDEOS");

/** Every file under `dir` whose name passes `keep`. Dotfiles (.DS_Store) are never assets. */
function walk(dir, keep) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, keep));
    else if (keep(e.name)) out.push(p);
  }
  return out;
}

const sources = walk("src", (name) => /\.tsx?$/.test(name))
  .filter((f) => !f.endsWith("media-manifest.ts"))
  .map((f) => readFileSync(f, "utf8"))
  .join("\n");

const problems = [];

// 1. Nothing on disk is stranded.
for (const key of [...imageKeys, ...videoKeys]) {
  if (!sources.includes(`"${key}"`)) problems.push(`stranded — nothing references "${key}"`);
}

// 2. Every file the manifest names exists, posters included.
const named = new Set();
for (const m of manifest.matchAll(/(?:src|poster): "(\/[^"]+)"/g)) {
  named.add(join("public", m[1]));
  if (!existsSync(join("public", m[1]))) problems.push(`missing on disk — public${m[1]}`);
}

// 3. Every file in public/ is in the manifest, so the first check can see it.
for (const file of walk("public", () => true)) {
  if (!named.has(file)) problems.push(`not in the manifest — ${file}`);
}

console.log(`assets: ${String(imageKeys.length)} images, ${String(videoKeys.length)} videos`);

if (problems.length) {
  console.error(`\n✗ ${String(problems.length)} asset problem(s):\n`);
  for (const p of problems) console.error(`  ${p}`);
  console.error("\nDelete the file, or reference it. Then: npm run media:manifest");
  process.exit(1);
}
console.log("✓ assets: all referenced, all present");
