/**
 * Client BOQ comparison: header detection (English and Arabic), steel/concrete classing, element
 * groups from descriptions and section headings, kg → t, variance per group.
 * Run: cd server && yarn test:boq-compare
 */
import assert from "assert";
import ExcelJS from "exceljs";
import { classify, compareBoq, groupOf, readClientBoq } from "../BoqCompareService";

(async () => {
  assert.strictEqual(groupOf("حديد تسليح الاعمدة"), "Columns");
  assert.strictEqual(groupOf("Reinforcement to tie beams"), "Tie beams");
  assert.strictEqual(groupOf("خرسانة مسلحة للبشة"), "Raft");
  assert.strictEqual(classify("حديد تسليح للأسقف", "طن"), "steel");
  assert.strictEqual(classify("Reinforced concrete C35 to columns", "m3"), "concrete");

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("BOQ");
  ws.addRow(["مشروع"]);
  ws.addRow(["البند", "البيان", "الوحدة", "الكمية", "الفئة"]);
  ws.addRow(["1", "خرسانة عادية نظافة تحت اللبشة", "م3", 300, 1000]);
  ws.addRow(["2", "خرسانة مسلحة للبشة", "م3", 2400, 3000]);
  ws.addRow(["", "أعمال الأعمدة", "", "", ""]); // a section heading
  ws.addRow(["3", "Concrete C35", "m3", 400, 3000]);
  ws.addRow(["4", "حديد تسليح", "طن", 110, 40000]);
  ws.addRow(["5", "حديد تسليح اللبشة", "كجم", 200000, 40]);
  const buf = Buffer.from(await wb.xlsx.writeBuffer());
  const client = await readClientBoq(buf, "client.xlsx");
  assert.strictEqual(client.rows.length, 5);
  assert.strictEqual(client.rows[2].group, "Columns", "section heading gives the element");

  const ours = [
    { item_no: "1", description: "Plain concrete (blinding) under footings", quantity: 355, unit: "m³", notes: "" },
    { item_no: "2", description: "Reinforced concrete: raft", quantity: 2538.35, unit: "m³", notes: "" },
    { item_no: "3", description: "Reinforced concrete: columns", quantity: 424, unit: "m³", notes: "" },
    { item_no: "4", description: "Reinforcement steel: raft", quantity: 205.29, unit: "tonnes", notes: "" },
    { item_no: "5", description: "Reinforcement steel: columns", quantity: 116.49, unit: "tonnes", notes: "" },
  ];
  const c = compareBoq(ours, client);
  const row = (kind: string, group: string) => c.rows.find((r) => r.kind === kind && r.group === group)!;
  assert.strictEqual(row("steel", "Raft").client, 200, "kg read as tonnes");
  assert.strictEqual(row("steel", "Raft").diffPct, 2.6);
  assert.strictEqual(row("steel", "Columns").client, 110);
  assert.strictEqual(row("concrete", "Plain concrete").client, 300);
  assert.strictEqual(c.totals.steel.ours, 321.78);
  assert.strictEqual(c.rows[0].kind, "steel", "steel first");
  console.log("All BOQ comparison tests passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
