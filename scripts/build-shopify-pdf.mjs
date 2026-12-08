/**
 * Prints docs/SHOPIFY.md, the owner's Shopify setup guide, as
 * docs/SHOPIFY.pdf — for paper or a second screen while working through it.
 *
 *   npm run docs:pdf
 *
 * The Markdown is the source and the PDF a copy: run this after editing the
 * guide. It reads the Markdown the guide uses — headings, paragraphs, rules,
 * checklists and lists two deep, tables, code, bold, italics and links — and
 * prints it with the Chromium that Playwright installs for the e2e suite.
 */
import { readFileSync, statSync } from "node:fs";
import { chromium } from "@playwright/test";

const SOURCE = "docs/SHOPIFY.md";
const OUTPUT = "docs/SHOPIFY.pdf";

/** The four parts of the work begin a page, so each can be worked through on its own sheets. */
const NEW_PAGE = /^[ABCD]\. /;

const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^-{3,}\s*$/;
const ITEM = /^(-|\d+\.)\s+(.*)$/;
const isBlank = (line) => line.trim() === "";
const isTable = (line) => line.trimStart().startsWith("|");
const startsBlock = (line) =>
  HEADING.test(line) || RULE.test(line) || isTable(line) || ITEM.test(line);

const escape = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Code spans are set aside first, so nothing inside one is read as anything
 * else, and put back last, so bold can still wrap one ("**Write down `x`**").
 */
function inline(text) {
  const codes = [];
  const marked = text.replace(/`([^`]+)`/g, (_whole, code) => {
    codes.push(`<code>${escape(code)}</code>`);
    return `\u0000${String(codes.length - 1)}\u0000`;
  });
  return escape(marked)
    .replace(/&lt;(https?:\/\/[^\s]+?)&gt;/g, '<a href="$1">$1</a>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])_([^_]+)_(?=[\s).,;:]|$)/g, "$1<em>$2</em>")
    .replace(/\u0000(\d+)\u0000/g, (_whole, index) => codes[Number(index)] ?? "");
}

function table(rows) {
  const cells = (row) =>
    row
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((cell) => inline(cell.trim()));
  const [head = "", , ...body] = rows;
  const header = cells(head)
    .map((c) => `<th>${c}</th>`)
    .join("");
  const lines = body
    .map(
      (row) =>
        `<tr>${cells(row)
          .map((c) => `<td>${c}</td>`)
          .join("")}</tr>`,
    )
    .join("");
  return `<table><thead><tr>${header}</tr></thead><tbody>${lines}</tbody></table>`;
}

function list(items, ordered) {
  const tag = ordered ? "ol" : "ul";
  const html = items.map((body) => {
    // "- [ ] …" is a step to tick off: printed with an empty box.
    const task = /^\[ \]\s+/.test(body[0] ?? "");
    const lines = task ? [(body[0] ?? "").replace(/^\[ \]\s+/, ""), ...body.slice(1)] : body;
    return `<li${task ? ' class="task"' : ""}>${blocks(lines)}</li>`;
  });
  return `<${tag}>${html.join("")}</${tag}>`;
}

/** Lines of one list item: its own, and those indented under it or continuing it. */
function item(lines, start, width) {
  const body = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (isBlank(line)) {
      // A blank line stays inside the item only if indented text follows.
      const next = lines.slice(i + 1).find((l) => !isBlank(l));
      if (next !== undefined && /^\s/.test(next)) {
        body.push("");
        i++;
        continue;
      }
      break;
    }
    if (/^\s/.test(line)) {
      body.push(line.replace(new RegExp(`^ {0,${String(width)}}`), ""));
      i++;
      continue;
    }
    // An unindented line that isn't a new block continues the paragraph.
    if (!startsBlock(line) && !isBlank(body.at(-1) ?? "")) {
      body.push(line);
      i++;
      continue;
    }
    break;
  }
  return { body, next: i };
}

/** Markdown lines, already out-dented to their container, as HTML. */
function blocks(lines) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (isBlank(line)) {
      i++;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = (heading[1] ?? "#").length;
      const text = heading[2] ?? "";
      const page = level === 2 && NEW_PAGE.test(text) ? ' class="new-page"' : "";
      out.push(`<h${String(level)}${page}>${inline(text)}</h${String(level)}>`);
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push("<hr>");
      i++;
      continue;
    }
    if (isTable(line)) {
      const rows = [];
      while (i < lines.length && isTable(lines[i] ?? "")) rows.push(lines[i++] ?? "");
      out.push(table(rows));
      continue;
    }
    const first = ITEM.exec(line);
    if (first) {
      const ordered = /^\d/.test(first[1] ?? "");
      const items = [];
      while (i < lines.length) {
        // Blank lines between two items of the same list don't end it.
        let j = i;
        while (j < lines.length && isBlank(lines[j] ?? "")) j++;
        const head = ITEM.exec(lines[j] ?? "");
        if (!head || /^\d/.test(head[1] ?? "") !== ordered) break;
        const marker = (lines[j] ?? "").length - (head[2] ?? "").length;
        const { body, next } = item(lines, j + 1, marker);
        items.push([head[2] ?? "", ...body]);
        i = next;
      }
      out.push(list(items, ordered));
      continue;
    }
    const paragraph = [line.trim()];
    i++;
    while (i < lines.length && !isBlank(lines[i] ?? "") && !startsBlock(lines[i] ?? "")) {
      paragraph.push((lines[i++] ?? "").trim());
    }
    out.push(`<p>${inline(paragraph.join(" "))}</p>`);
  }
  return out.join("\n");
}

const CSS = `
  body { font: 10pt/1.5 Georgia, "Times New Roman", serif; color: #201f1d; margin: 0; }
  h1 { font-size: 22pt; font-weight: normal; margin: 0 0 8pt; }
  h2 { font-size: 15pt; font-weight: normal; color: #7d5411; margin: 20pt 0 8pt;
       padding-bottom: 3pt; border-bottom: 1px solid #d9d2c3; break-after: avoid; }
  h2.new-page { break-before: page; margin-top: 0; }
  h3 { font-size: 11.5pt; margin: 14pt 0 6pt; break-after: avoid; }
  p { margin: 0 0 7pt; }
  ul, ol { margin: 0 0 8pt; padding-left: 18pt; }
  li { margin: 0 0 4pt; break-inside: avoid; }
  li > p { margin: 0 0 3pt; }
  li > ul, li > ol { margin: 3pt 0 4pt; }
  li.task { list-style: none; position: relative; }
  li.task::before { content: ""; position: absolute; left: -16pt; top: 2.5pt;
                    width: 9pt; height: 9pt; border: 1px solid #7d5411; border-radius: 1.5pt; }
  code { font: 8.6pt Menlo, Consolas, monospace; background: #f3f2f2; padding: 0 2pt;
         border-radius: 2pt; overflow-wrap: break-word; }
  table { width: 100%; border-collapse: collapse; margin: 6pt 0 10pt; font-size: 8.8pt; line-height: 1.4; }
  th, td { border: 1px solid #d9d2c3; padding: 4pt 5pt; text-align: left; vertical-align: top; }
  th { background: #f3f2f2; }
  tr { break-inside: avoid; }
  a { color: #7d5411; text-decoration: none; overflow-wrap: break-word; }
  hr { border: 0; border-top: 1px solid #d9d2c3; margin: 14pt 0; }
`;

const printed = new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date());
const body = blocks(readFileSync(SOURCE, "utf8").split("\n"));
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Heirloom Scents — Shopify setup</title><style>${CSS}</style></head>
<body>${body}</body></html>`;

const edge = "font: 8px Georgia, serif; width: 100%; margin: 0 0.7in;";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.pdf({
    path: OUTPUT,
    format: "Letter",
    printBackground: true,
    outline: true,
    tagged: true,
    displayHeaderFooter: true,
    headerTemplate: `<div style="${edge} color: #7d5411; display: flex; justify-content: space-between;"><span>Heirloom Scents — Shopify setup</span><span>Printed from ${SOURCE}, ${printed}</span></div>`,
    footerTemplate: `<div style="${edge} color: #6b6b6b; text-align: center;"><span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
    margin: { top: "0.8in", bottom: "0.7in", left: "0.7in", right: "0.7in" },
  });
} finally {
  await browser.close();
}
console.log(`✓ ${OUTPUT}: ${String(Math.round(statSync(OUTPUT).size / 1024))} KB`);
