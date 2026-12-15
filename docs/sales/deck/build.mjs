// Builds what the founder carries to the meeting from deck.html:
//   present.html    one file, fonts and pictures inside it, opens with no internet
//   deck.pdf        the 12 slides, one per page
//   deck-notes.pdf  each slide with its speaker note under it
// Run from this folder: node build.mjs
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const types = { ".woff2": "font/woff2", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml" };
const waiting = [];

function inline(path) {
  const file = resolve(here, path);
  if (!existsSync(file)) {
    waiting.push(path);
    return path; // the page shows its marked gap for a missing picture
  }
  return `data:${types[extname(file)]};base64,${readFileSync(file).toString("base64")}`;
}

const html = readFileSync(resolve(here, "deck.html"), "utf8")
  .replace(/url\("([^"]+)"\)/g, (_, path) => `url("${inline(path)}")`)
  .replace(/<img src="([^"]+)"/g, (_, path) => `<img src="${inline(path)}"`);
writeFileSync(resolve(here, "present.html"), html);

const chrome = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const page = pathToFileURL(resolve(here, "present.html")).href;
for (const [out, query] of [["deck.pdf", ""], ["deck-notes.pdf", "?notes"]]) {
  execFileSync(chrome, ["--headless=new", "--no-pdf-header-footer", "--virtual-time-budget=3000", `--print-to-pdf=${resolve(here, out)}`, page + query], { stdio: "ignore" });
}

console.log("Built present.html, deck.pdf and deck-notes.pdf.");
console.log(waiting.length ? `Waiting for screenshots:\n  ${waiting.join("\n  ")}` : "Every screenshot is in.");
