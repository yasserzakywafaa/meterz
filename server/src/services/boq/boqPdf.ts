/** The bill of quantities as a PDF to send: A4, the figures first, the lines in sections, then what is not in them. */

import { readFileSync } from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import type { BoqItem } from "../../models/types/boq";
import { amountOf, type BoqPaper, figuresOf, notCounted, number, sectionsOf } from "./boqDocument";
import { MATERIAL_TEXT, priceText, pricesIntro, rateText } from "./marketRates";

const ASSETS = path.resolve(__dirname, "../../../assets");
const INK = "#15212B";
const MUTED = "#5B6874";
const BLUE = "#1B4B9B";
const PAPER = "#F1F4F7";
const LINE = "#C9D1D9";
const MARGIN = 40;
const FOOT = 52;

type Doc = PDFKit.PDFDocument;
type Weight = "regular" | "bold";
/** `gap`: the space before it; `at`: its place in the line as read */
type Word = { text: string; width: number; gap: number; at: number };
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFC]/;
const PIECES = new RegExp(`${ARABIC.source}+|(?:(?!${ARABIC.source}).)+`, "g");
/** Signs the page font does not have. */
const PLAIN: [RegExp, string][] = [[/∅|⌀/g, "Ø"], [/≤/g, "<="], [/≥/g, ">="], [/→/g, "to"], [/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ""], [/\s+/g, " "]];

/** Text with a font per word, so that Arabic names stand in a Latin line and the other way round. */
const writer = (doc: Doc) => {
  const font = (word: string, weight: Weight) => doc.font(ARABIC.test(word) ? `arabic-${weight}` : weight);
  const layout = (text: unknown, width: number, size: number, weight: Weight) => {
    const clean = PLAIN.reduce((s, [re, to]) => s.replace(re, to), String(text ?? "")).trim();
    doc.fontSize(size);
    const space = doc.font(weight).widthOfString(" ");
    const lines: { words: Word[]; width: number }[] = [{ words: [], width: 0 }];
    const put = (word: string, gap: number) => {
      const w = font(word, weight).widthOfString(word);
      let line = lines[lines.length - 1];
      if (line.words.length && line.width + gap + w > width) lines.push((line = { words: [], width: 0 }));
      // one word wider than its column: cut it
      if (w > width && word.length > 1) {
        const at = Math.max(1, Math.floor((word.length * width) / w) - 1);
        put(word.slice(0, at), gap);
        return put(word.slice(at), 0);
      }
      const before = line.words.length ? gap : 0;
      line.words.push({ text: word, width: w, gap: before, at: line.words.length });
      line.width += before + w;
    };
    // a full stop after an Arabic word is a piece of its own, set in the other font without a space
    for (const word of clean.split(" ")) (word.match(PIECES) ?? []).forEach((piece, n) => put(piece, n ? 0 : space));
    return { lines, space, rtl: ARABIC.test((clean.match(/\p{L}/u) ?? [""])[0]) };
  };
  const height = (text: unknown, width: number, size: number, weight: Weight = "regular") => layout(text, width, size, weight).lines.length * size * 1.32;
  const write = (text: unknown, x: number, y: number, width: number, size: number, o: { weight?: Weight; color?: string; right?: boolean } = {}) => {
    const weight = o.weight ?? "regular";
    const { lines, space, rtl } = layout(text, width, size, weight);
    doc.fillColor(o.color ?? INK);
    lines.forEach((line, n) => {
      // runs of one script keep their order, the other way round inside a line of the other script
      const runs: Word[][] = [];
      for (const w of line.words) {
        const last = runs[runs.length - 1];
        if (last && ARABIC.test(last[0].text) === ARABIC.test(w.text)) last.push(w);
        else runs.push([w]);
      }
      const shown = (rtl ? runs.reverse() : runs).flatMap((r) => (ARABIC.test(r[0].text) ? r.reverse() : r));
      let at = o.right ? x + width - line.width : x;
      shown.forEach((w, k) => {
        const last = shown[k - 1];
        if (last) at += Math.abs(last.at - w.at) === 1 ? (last.at > w.at ? last.gap : w.gap) : space;
        font(w.text, weight).fontSize(size).text(w.text, at, y + size * (0.95 + n * 1.32), { lineBreak: false, baseline: "alphabetic" });
        at += w.width;
      });
    });
    return lines.length * size * 1.32;
  };
  return { height, write };
};

const logo = (doc: Doc, x: number, y: number, height: number) => {
  const svg = readFileSync(path.join(ASSETS, "brand/meterz_logo.svg"), "utf8");
  const [left, top, , high] = /viewBox="([^"]+)"/.exec(svg)![1].split(" ").map(Number);
  doc.save().translate(x, y).scale(height / high).translate(-left, -top);
  for (const [, color, d] of svg.matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)) doc.path(d).fill(color);
  doc.restore();
};

export const buildBoqPdf = (paper: BoqPaper): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    const title = paper.project ? `Bill of quantities: ${paper.project}` : "Bill of quantities";
    const doc = new PDFDocument({ size: "A4", margin: MARGIN, bufferPages: true, info: { Title: title, Creator: "Meterz" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.registerFont("regular", path.join(ASSETS, "fonts/Archivo-Regular.ttf"));
    doc.registerFont("bold", path.join(ASSETS, "fonts/Archivo-SemiBold.ttf"));
    doc.registerFont("arabic-regular", path.join(ASSETS, "fonts/PlexSansArabic-Regular.ttf"));
    doc.registerFont("arabic-bold", path.join(ASSETS, "fonts/PlexSansArabic-SemiBold.ttf"));
    const { height, write } = writer(doc);
    const wide = doc.page.width - 2 * MARGIN;
    const end = doc.page.height - FOOT;
    const rule = (y: number, color = LINE, w = 0.6) => doc.moveTo(MARGIN, y).lineTo(MARGIN + wide, y).lineWidth(w).strokeColor(color).stroke();

    // rate and amount always: an unpriced BOQ is filled in by hand
    const columns = [
      { title: "No.", width: 44 },
      { title: "Description", width: 235 },
      { title: "Unit", width: 42 },
      { title: "Quantity", width: 58, right: true },
      { title: "Rate", width: 58, right: true },
      { title: paper.currency ? `Amount ${paper.currency}` : "Amount", width: 78, right: true },
    ];
    const at = columns.map((_, i) => MARGIN + columns.slice(0, i).reduce((a, c) => a + c.width, 0));

    logo(doc, MARGIN, MARGIN, 20);
    write((paper.date ?? new Date()).toISOString().slice(0, 10), MARGIN, MARGIN + 4, wide, 9, { color: MUTED, right: true });
    let y = MARGIN + 46;
    y += write("Bill of quantities", MARGIN, y, wide, 22, { weight: "bold" }) + 2;
    if (paper.project) y += write(paper.project, MARGIN, y, wide, 12) + 2;
    if (paper.reference) y += write(`Tender reference: ${paper.reference}`, MARGIN, y, wide, 9, { color: MUTED });
    if (paper.files?.length) y += write(`Measured from: ${paper.files.join(", ")}`, MARGIN, y, wide, 9, { color: MUTED });
    y += 14;

    const figures = figuresOf(paper);
    if (figures.length) {
      // an amount of money is longer than a quantity
      const share = figures.map((f) => (f.money ? 1.5 : 1));
      const unit = wide / share.reduce((a, b) => a + b, 0);
      const size = figures.length > 4 ? 12 : 14;
      const innerOf = (i: number) => share[i] * unit - 20;
      const tall = Math.max(...figures.map((f, i) => height(f.label, innerOf(i), 8) + height(f.value, innerOf(i), size, "bold") + (f.note ? height(f.note, innerOf(i), 7.5) : 0))) + 24;
      doc.rect(MARGIN, y, wide, tall).lineWidth(0.6).strokeColor(LINE).stroke();
      figures.forEach((f, i) => {
        const x = MARGIN + share.slice(0, i).reduce((a, b) => a + b, 0) * unit;
        const inner = innerOf(i);
        if (i) doc.moveTo(x, y).lineTo(x, y + tall).strokeColor(LINE).stroke();
        let down = y + 9 + write(f.label, x + 10, y + 9, inner, 8, { color: MUTED }) + 2;
        down += write(f.value, x + 10, down, inner, size, { weight: "bold" });
        if (f.note) write(f.note, x + 10, down, inner, 7.5, { color: MUTED });
      });
      y += tall + 8;
      if (paper.basis) y += write(paper.basis, MARGIN, y, wide, 8.5, { color: MUTED });
      y += 10;
    }

    const head = () => {
      doc.rect(MARGIN, y, wide, 20).fill(BLUE);
      columns.forEach((c, i) => write(c.title, at[i] + 6, y + 5.5, c.width - 12, 8, { weight: "bold", color: "#FFFFFF", right: c.right }));
      y += 20;
    };
    const turn = (need: number, table = true) => {
      if (y + need <= end) return;
      doc.addPage();
      y = MARGIN;
      if (table) head();
    };
    const middle = columns[1].width - 12;
    /** under the description: what was measured, and where the rate comes from */
    const smallOf = (i: BoqItem) => [i.notes, paper.prices ? priceText(i) : ""].filter((s): s is string => !!s);
    const tallOf = (i: BoqItem) => 11 + height(i.description, middle, 9) + smallOf(i).reduce((a, s) => a + height(s, middle, 7.5) + 1, 0);
    const row = (i: BoqItem, priced: boolean) => {
      const tall = tallOf(i);
      turn(tall);
      const amount = priced ? amountOf(i) : null;
      const cells = [i.item_no, null, i.unit, number(i.quantity ?? 0), priced && i.rate != null ? number(i.rate) : "", amount ? number(amount) : ""];
      cells.forEach((c, n) => c && write(c, at[n] + 6, y + 5, columns[n].width - 12, 9, { right: columns[n].right, weight: n === 3 ? "bold" : "regular", color: n === 0 ? MUTED : INK }));
      let down = y + 5 + write(i.description, at[1] + 6, y + 5, middle, 9);
      for (const s of smallOf(i)) down += 1 + write(s, at[1] + 6, down + 1, middle, 7.5, { color: MUTED });
      y += tall;
      rule(y);
    };
    const total = (label: string, amount: number, strong: boolean) => {
      turn(20);
      write(label, at[1] + 6, y + 5, middle, 9, { weight: strong ? "bold" : "regular", color: strong ? INK : MUTED });
      write(number(amount), at[4], y + 5, columns[4].width + columns[5].width - 6, 9, { right: true, weight: "bold" });
      y += 20;
      rule(y, strong ? INK : LINE);
    };

    head();
    let sum = 0;
    for (const s of sectionsOf(paper.items)) {
      if (s.title) {
        turn(20 + tallOf(s.items[0]));
        doc.rect(MARGIN, y, wide, 20).fill(PAPER);
        write(s.title, MARGIN + 6, y + 5, wide - 12, 9, { weight: "bold" });
        y += 20;
        rule(y);
      }
      for (const i of s.items) row(i, true);
      const own = s.items.reduce((a, i) => a + (amountOf(i) ?? 0), 0);
      sum += own;
      if (s.title && own) total(`Total ${s.title.toLowerCase()}`, own, false);
    }
    if (sum) total("Total", sum, true);

    const entry = (label: string, what: string, value = "", link?: string) => {
      const inner = [140, value ? 285 : wide - 152, 78];
      const tall = Math.max(height(label, inner[0], 9, "bold"), height(what, inner[1], 9)) + 11;
      turn(tall, false);
      write(label, MARGIN, y + 5, inner[0], 9, { weight: "bold" });
      write(what, MARGIN + 152, y + 5, inner[1], 9, link ? { color: BLUE } : {});
      if (link) doc.link(MARGIN + 152, y + 5, inner[1], tall - 11, link);
      if (value) write(value, MARGIN + wide - inner[2], y + 5, inner[2], 9, { weight: "bold", right: true });
      y += tall;
      rule(y);
    };

    if (paper.prices) {
      const { prices } = paper;
      y += 22;
      turn(90, false);
      y += write("Prices used", MARGIN, y, wide, 12, { weight: "bold" }) + 3;
      y += write(pricesIntro(prices), MARGIN, y, wide, 8.5, { color: MUTED }) + 6;
      rule(y, INK);
      for (const r of prices.rates) entry(MATERIAL_TEXT[r.material], `${rateText(r, prices.currency)}. Source: ${r.sourceName}`, "", r.sourceUrl);
    }

    const aside = notCounted(paper.items);
    const missing = paper.missing ?? [];
    if (aside.length || missing.length) {
      y += 22;
      turn(70, false);
      y += write("Not in the quantities above", MARGIN, y, wide, 12, { weight: "bold" }) + 6;
      rule(y, INK);
      for (const i of aside) {
        const [label, ...rest] = i.description.split(": ");
        entry(label, `${rest.join(": ").replace(/^./, (c) => c.toUpperCase())}. ${i.notes ?? ""}`, `${number(i.quantity)} ${i.unit}`);
      }
      for (const m of missing) entry(m.of === "always" ? m.element : `${m.of === "steel" ? "Steel" : "Concrete"}: ${m.element.toLowerCase()}`, m.what);
    }

    const pages = doc.bufferedPageRange().count;
    for (let p = 0; p < pages; p++) {
      doc.switchToPage(p);
      doc.page.margins.bottom = 0;
      const foot = doc.page.height - 32;
      rule(foot - 8);
      write(`${title}. Made with Meterz.`, MARGIN, foot, wide - 80, 7.5, { color: MUTED });
      write(`Page ${p + 1} of ${pages}`, MARGIN, foot, wide, 7.5, { color: MUTED, right: true });
    }
    doc.end();
  });
