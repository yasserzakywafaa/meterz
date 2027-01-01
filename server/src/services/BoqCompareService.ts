/**
 * Compare a client's BOQ with the takeoff.
 *
 * The QS gets a BOQ from the client (Excel or CSV, English or Arabic) and wants to know, element by
 * element, whether its steel and concrete quantities hold up. The client's rows are read without AI:
 * the header row is found by name, each row is classed as steel or concrete (or other) and given an
 * element group from its description, and the groups are set next to the takeoff's BOQ groups.
 */

import ExcelJS from "exceljs";
import type { BoqItem } from "../models/types/boq";
import { isAllowance } from "./boq/allowanceLine";

export interface ClientRow {
  row: number;
  item_no: string;
  description: string;
  quantity: number;
  unit: string;
  kind: "steel" | "concrete" | "other";
  group: string;
}

export interface CompareRow {
  kind: "steel" | "concrete";
  group: string;
  unit: string;
  ours: number;
  client: number;
  /** ours − client */
  diff: number;
  /** relative to the client (null when the client has none) */
  diffPct: number | null;
  clientRows: number[];
}

export interface BoqComparison {
  sheet: string;
  rows: CompareRow[];
  totals: { steel: { ours: number; client: number }; concrete: { ours: number; client: number } };
  /** client rows that are steel or concrete but could not be given an element (counted in the totals) */
  unassigned: ClientRow[];
  readRows: number;
}

const HEAD = {
  item_no: /^(item|item\s*no\.?|no\.?|ref\.?|م|البند|رقم\s*البند)$/i,
  description: /(desc|description|particulars|work\s*item|البيان|الوصف|بيان\s*الاعمال|بيان\s*الأعمال)/i,
  quantity: /^(qty|quantity|quant\.?|الكمية|الكميه)$/i,
  unit: /^(unit|uom|u\.?o\.?m|الوحدة|الوحده)$/i,
};

const STEEL = /(reinforc|rebar|steel\s*bar|high\s*tensile|\bbars?\b|mesh|حديد|تسليح)/i;
const CONCRETE = /(concrete|خرسان|\bpc\b|\brc\b|blinding|lean)/i;
const PLAIN = /(plain|blinding|lean|\bpc\b|عادي|عادية|نظافة|نظافه)/i;

/** Element groups as the takeoff names them, with English and Arabic words. Order matters. */
const GROUPS: Array<[string, RegExp]> = [
  ["Raft", /(raft|\bmat\b|لبش)/i],
  ["Tie beams", /(tie\s*beam|ground\s*beam|grade\s*beam|سمل|ميد|الميدات|شدادات)/i],
  ["Isolated footings", /(footing|foundation|base|قواعد|قاعدة|اساسات|أساسات)/i],
  ["Slab on grade", /(on\s*grade|ground\s*slab|ground\s*bearing|\bsog\b|بلاطة\s*ارضية|بلاطة\s*أرضية)/i],
  ["Stairs", /(stair|سلم|سلالم|درج)/i],
  ["Core walls", /(core|shear\s*wall|كور|حوائط\s*قص)/i],
  ["Walls", /(wall|retaining|حوائط|حائط|سانده|ساندة)/i],
  ["Columns", /(column|اعمدة|أعمدة|عمود)/i],
  ["Beams", /(beam|كمرات|كمر)/i],
  ["Suspended slabs", /(slab|roof|floor|سقف|اسقف|أسقف|بلاط)/i],
];

const toNumber = (v: unknown): number => {
  if (v == null) return NaN;
  if (typeof v === "number") return v;
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
    if (o.result != null) return toNumber(o.result);
    if (o.richText) return toNumber(o.richText.map((r) => r.text).join(""));
    if (o.text != null) return toNumber(o.text);
    return NaN;
  }
  const s = String(v).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/,/g, "").trim();
  const m = s.match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : NaN;
};

const toText = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "object") {
    const o = v as { result?: unknown; text?: unknown; richText?: Array<{ text: string }> };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.text != null) return String(o.text);
    if (o.result != null) return String(o.result);
  }
  return String(v).trim();
};

export const groupOf = (text: string): string => GROUPS.find(([, re]) => re.test(text))?.[0] ?? "";

/** Steel or concrete, from the description and the unit (t / kg vs m³). */
export const classify = (description: string, unit: string): ClientRow["kind"] => {
  const u = unit.toLowerCase().replace(/\s/g, "");
  const tonnes = /^(t|ton|tons|tonne|tonnes|طن|kg|كجم|كيلو)$/.test(u);
  const cubic = /^(m3|m³|cum|cu\.?m|م3|م٣|متر\s*مكعب)$/.test(u);
  if (STEEL.test(description) && (tonnes || !cubic)) return "steel";
  if (CONCRETE.test(description) || cubic) return CONCRETE.test(description) ? "concrete" : "other";
  return "other";
};

/** CSV rows (RFC 4180): quoted fields may hold the separator, doubled quotes and line breaks. */
export const parseCsv = (text: string, sep = ","): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
};

/** The rows of a client BOQ (first sheet with a description column). */
export const readClientBoq = async (buffer: Buffer, fileName: string): Promise<{ sheet: string; rows: ClientRow[] }> => {
  let tables: Array<{ name: string; rows: unknown[][] }> = [];
  if (/\.csv$/i.test(fileName)) {
    const text = buffer.toString("utf8").replace(/^﻿/, "");
    const first = text.split("\n")[0];
    const sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
    tables = [{ name: fileName, rows: parseCsv(text, sep) }];
  } else {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
    tables = wb.worksheets.map((ws) => {
      const rows: unknown[][] = [];
      ws.eachRow({ includeEmpty: true }, (row, n) => {
        rows[n - 1] = (row.values as unknown[]).slice(1);
      });
      return { name: ws.name, rows: Array.from(rows, (r) => r || []) };
    });
  }
  for (const t of tables) {
    for (let h = 0; h < Math.min(25, t.rows.length); h++) {
      const cols: Partial<Record<keyof typeof HEAD, number>> = {};
      t.rows[h].forEach((c, j) => {
        const name = toText(c);
        if (!name) return;
        for (const [k, re] of Object.entries(HEAD) as Array<[keyof typeof HEAD, RegExp]>) {
          if (cols[k] == null && re.test(name)) cols[k] = j;
        }
      });
      if (cols.description == null || cols.quantity == null) continue;
      const rows: ClientRow[] = [];
      // a section heading ("Reinforced concrete works – columns") gives its rows their element
      let section = "";
      for (let i = h + 1; i < t.rows.length; i++) {
        const r = t.rows[i];
        const description = toText(r[cols.description]);
        const quantity = toNumber(r[cols.quantity]);
        const unit = cols.unit != null ? toText(r[cols.unit]) : "";
        if (!description) continue;
        if (!Number.isFinite(quantity) || quantity <= 0) {
          section = groupOf(description) || section;
          continue;
        }
        const kind = classify(description, unit);
        rows.push({
          row: i + 1,
          item_no: cols.item_no != null ? toText(r[cols.item_no]) : "",
          description: description.slice(0, 300),
          quantity,
          unit,
          kind: kind === "concrete" && PLAIN.test(description) ? "concrete" : kind,
          group: groupOf(description) || section,
        });
      }
      if (rows.length) return { sheet: t.name, rows };
    }
  }
  throw new Error("No BOQ table found: the file needs a description column and a quantity column (English or Arabic headers).");
};

/** Our BOQ items → per (kind, group) totals, steel in tonnes and concrete in m³. */
const ourGroups = (items: BoqItem[]) => {
  const m = new Map<string, number>();
  for (const i of items) {
    if (isAllowance(i)) continue;
    const u = (i.unit || "").toLowerCase().trim();
    // imperial takeoffs bill concrete in CY and steel in US (short) tons
    const usTons = /^(tons?|short\s*tons?)$/.test(u);
    const cy = /^(cy|cu\.?\s*yd|yd3|yd³)$/.test(u);
    const steel = /^t(onnes)?$/.test(u) || usTons;
    const cubic = /m³|m3/.test(u) || cy;
    const qty = (i.quantity || 0) * (usTons ? 0.90718474 : cy ? 0.764554858 : 1);
    if (!steel && !cubic) continue;
    // excavation, backfill, fill and the like are m³ but not concrete
    if (cubic && !/concrete|blinding|screed|\bpcc\b|\brcc\b|خرسان/i.test(i.description)) continue;
    const text = i.description.replace(/^(reinforcement steel|reinforced concrete):\s*/i, "");
    const plain = /plain concrete|blinding/i.test(i.description);
    const group = plain ? "Plain concrete" : groupOf(text) || text;
    const key = `${steel ? "steel" : "concrete"}|${group}`;
    m.set(key, (m.get(key) || 0) + qty);
  }
  return m;
};

const r2 = (v: number) => Math.round(v * 100) / 100;

export const compareBoq = (ours: BoqItem[], client: { sheet: string; rows: ClientRow[] }): BoqComparison => {
  const a = ourGroups(ours);
  const b = new Map<string, { v: number; rows: number[] }>();
  const unassigned: ClientRow[] = [];
  for (const r of client.rows) {
    if (r.kind === "other") continue;
    const kg = /^(kg|كجم|كيلو)$/i.test(r.unit.trim());
    const q = r.kind === "steel" && kg ? r.quantity / 1000 : r.quantity;
    const plain = r.kind === "concrete" && PLAIN.test(r.description);
    const group = plain ? "Plain concrete" : r.group;
    if (!group) unassigned.push(r);
    const key = `${r.kind}|${group || "Other"}`;
    const cur = b.get(key) || { v: 0, rows: [] };
    cur.v += q;
    cur.rows.push(r.row);
    b.set(key, cur);
  }
  const keys = [...new Set([...a.keys(), ...b.keys()])];
  const order = ["Plain concrete", ...GROUPS.map(([g]) => g), "Other"];
  keys.sort((x, y) => {
    const [kx, gx] = x.split("|");
    const [ky, gy] = y.split("|");
    if (kx !== ky) return kx === "steel" ? -1 : 1;
    const ix = order.indexOf(gx);
    const iy = order.indexOf(gy);
    return (ix < 0 ? 99 : ix) - (iy < 0 ? 99 : iy);
  });
  const rows: CompareRow[] = keys.map((k) => {
    const [kind, group] = k.split("|") as [CompareRow["kind"], string];
    const ov = a.get(k) || 0;
    const cv = b.get(k)?.v || 0;
    return { kind, group, unit: kind === "steel" ? "t" : "m³", ours: r2(ov), client: r2(cv), diff: r2(ov - cv), diffPct: cv ? Math.round(((ov - cv) / cv) * 1000) / 10 : null, clientRows: b.get(k)?.rows || [] };
  });
  const sum = (kind: string, src: "ours" | "client") => r2(rows.filter((r) => r.kind === kind).reduce((s, r) => s + r[src], 0));
  return {
    sheet: client.sheet,
    rows,
    totals: { steel: { ours: sum("steel", "ours"), client: sum("steel", "client") }, concrete: { ours: sum("concrete", "ours"), client: sum("concrete", "client") } },
    unassigned,
    readRows: client.rows.length,
  };
};
