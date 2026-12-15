/**
 * Client BOQ comparison: header detection (English and Arabic), steel/concrete classing, element
 * groups from descriptions and section headings, kg → t, variance per group.
 * Run: cd server && yarn test:boq-compare
 */
import { scheduleCoverage, steelGroupOf, type RebarSchedules } from "../bimTakeoff/rebarSchedule";
import assert from "assert";
import ExcelJS from "exceljs";
import { classify, compareBoq, groupOf, parseCsv, readClientBoq } from "../BoqCompareService";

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
    // earthworks are m³ but not concrete
    { item_no: "6", description: "Excavation for foundations", quantity: 900, unit: "m³", notes: "" },
    { item_no: "7", description: "Backfill around foundations with excavated material", quantity: 500, unit: "m³", notes: "" },
  ];
  const c = compareBoq(ours, client);
  const row = (kind: string, group: string) => c.rows.find((r) => r.kind === kind && r.group === group)!;
  assert.strictEqual(row("steel", "Raft").client, 200, "kg read as tonnes");
  assert.strictEqual(row("steel", "Raft").diffPct, 2.6);
  assert.strictEqual(row("steel", "Columns").client, 110);
  assert.strictEqual(row("concrete", "Plain concrete").client, 300);
  assert.strictEqual(c.totals.steel.ours, 321.78);
  assert.strictEqual(c.rows[0].kind, "steel", "steel first");
  // schedules replace a measured group only when they cover it: exact group, every floor
  const sched = {
    schedules: [], by_dia: {}, total_kg: 70000, checks: [],
    lines: [
      { group: "Walls", floor: "", kg: 30000, by_dia: { "12": 30000 }, files: ["w.xlsx"] },
      { group: "Columns", floor: "Ground floor", kg: 40000, by_dia: { "16": 40000 }, files: ["c.xlsx"] },
    ],
  } as unknown as RebarSchedules;
  const measured = [
    { item_no: "1", description: "Reinforcement steel: walls", quantity: 25, unit: "tonnes", notes: "" },
    { item_no: "2", description: "Reinforcement steel: core walls", quantity: 9, unit: "tonnes", notes: "" },
    { item_no: "3", description: "Reinforcement steel: columns", quantity: 120, unit: "tonnes", notes: "" },
  ];
  const cov = scheduleCoverage(sched, measured);
  assert.deepStrictEqual([...cov.replaced], ["walls"], "core walls are not walls; columns of one floor do not replace all floors");
  assert.strictEqual(cov.notes.length, 1);

  // a sheet with no weights replaces nothing
  const empty = { ...sched, lines: [{ group: "Walls", floor: "", kg: 0, by_dia: {}, files: ["e.xlsx"] }] } as RebarSchedules;
  assert.strictEqual(scheduleCoverage(empty, measured).replaced.size, 0);
  // nor does one whose rows are partly unweighed, unless it weighs at least the measured steel
  const partly = { ...sched, lines: [{ group: "Walls", floor: "", kg: 2000, by_dia: {}, files: ["p.xlsx"], unmeasured_rows: 40 }] } as RebarSchedules;
  assert.strictEqual(scheduleCoverage(partly, measured).replaced.size, 0);

  // floor schedules replace a group when they list every floor its measured steel comes from
  const floorsSched = {
    ...sched,
    lines: [
      { group: "Columns", floor: "Ground floor", kg: 60000, by_dia: {}, files: ["gf.xlsx"] },
      { group: "Columns", floor: "First floor", kg: 65000, by_dia: {}, files: ["1f.xlsx"] },
    ],
  } as RebarSchedules;
  const both = new Map([["columns", ["01-GROUND", "02-FIRST"]]]);
  assert(scheduleCoverage(floorsSched, measured, both).replaced.has("columns"));
  assert.strictEqual(scheduleCoverage(floorsSched, measured, both).notes.length, 0, "matched floors need no check");
  // a floor without a schedule is named in the note
  const three = new Map([["columns", ["01-GROUND", "02-FIRST", "03-SECOND"]]]);
  assert(/Second floor/.test(scheduleCoverage(floorsSched, measured, three).notes[0]));
  // floors that cannot be matched: used when they weigh at least the measured steel, with a check
  const fc = scheduleCoverage(floorsSched, measured, new Map([["columns", ["TANK T.O.C"]]]));
  assert(fc.replaced.has("columns") && /Check that they cover every floor/.test(fc.notes[0]));
  const light = { ...floorsSched, lines: floorsSched.lines.slice(0, 1) } as RebarSchedules;
  assert(!scheduleCoverage(light, measured).replaced.has("columns"), "60 t of schedules do not replace 120 t measured");

  // steel not split by element: replaced only as a whole
  const ungrouped = [{ item_no: "1", description: "Reinforcement Steel Bars", quantity: 100, unit: "tonnes", notes: "" }];
  const ug = scheduleCoverage(sched, ungrouped);
  assert.strictEqual(ug.replaceUngrouped, false, "70 t of schedules do not replace 100 t of unsplit steel");
  assert.strictEqual(ug.replaced.size, 0);
  assert.strictEqual(scheduleCoverage(sched, [{ ...ungrouped[0], quantity: 60 }]).replaceUngrouped, true);

  // imperial takeoffs: CY and US tons converted
  const imp = compareBoq(
    [
      { item_no: "1", description: "Reinforced concrete: raft", quantity: 100, unit: "CY", notes: "" },
      { item_no: "2", description: "Reinforcement steel: raft", quantity: 10, unit: "tons", notes: "" },
    ],
    client,
  );
  assert.strictEqual(imp.rows.find((r) => r.kind === "concrete" && r.group === "Raft")!.ours, 76.46);
  assert.strictEqual(imp.rows.find((r) => r.kind === "steel" && r.group === "Raft")!.ours, 9.07);
  assert.strictEqual(steelGroupOf(measured[1]), "core walls");

  // a CSV with quoted fields holding commas, doubled quotes and a line break
  const csv = 'Item,Description,Unit,Qty\n1,"Concrete C35, columns",m3,120\n2,"Reinforcement to ""raft""\nall bars",t,"1,5"\n';
  assert.deepStrictEqual(parseCsv(csv)[2], ["2", 'Reinforcement to "raft"\nall bars', "t", "1,5"]);
  const fromCsv = await readClientBoq(Buffer.from(csv), "client.csv");
  assert.strictEqual(fromCsv.rows[0].quantity, 120, "a comma inside quotes does not shift the columns");
  assert.strictEqual(fromCsv.rows[0].group, "Columns");

  console.log("All BOQ comparison tests passed");
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
