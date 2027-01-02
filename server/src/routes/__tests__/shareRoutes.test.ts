import type { Server } from "http";
import type { AddressInfo } from "net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Signed in as the role in the x-role header; nobody without it.
vi.mock("../../middleware/authMiddleware", () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    const role = req.get("x-role");
    if (!role) return res.status(401).json({ message: "Unauthorized" });
    req.user = { _id: `id-${role}`, role };
    next();
  },
}));

import CONFIG from "../../config";
import { apiGuard } from "../../middleware/apiGuards";
import { currentRulebook, memoryRulebookStore, rulebookVersion, saveRuleEdit, setRulebookStore } from "../../services/steelTakeoff/rulebookEdits";
import { countDemoWith } from "../../services/demoDays";
import { MAX_ANSWERS, MAX_SHARES, memoryShareStore, removeSharesOf, setShareStore, type ShareStore, type ShareView } from "../../services/takeoffShares";
import { createMarketPriceService, memoryPriceStore, setMarketPrices, today } from "../../services/marketPrices/MarketPriceService";
import shareRoutes from "../shareRoutes";

let server: Server;
let base = "";
let store: ShareStore;
const MINE = "/api/v1/qto/shares";
const READ = (id: string) => `/api/v1/share/${id}`;
const call = async (method: string, path: string, role?: string, body?: unknown) => {
  const r = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(role ? { "x-role": role } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, body: (await r.json()) as any };
};

const result = () => ({
  steelT: 12.5, concreteM3: 80, partial: true,
  items: [{ item_no: "F-1", description: "Reinforcement steel: footings", quantity: 12.5, unit: "t", notes: "secret-plan.pdf", rate: 5 }],
  by_dia: { 12: 9000, 16: 3500 },
  steel: {
    total_kg: 12500, unconfirmed_kg: 4000, assumed_kg: 700, allowance_kg: null,
    open: [{ element: "slab", what: "additional", reason: "bars drawn in the sections of secret-plan (A) are not taken off; compare them with the plans", count: 1, kg: null, ids: ["x"] }],
  },
  concrete: { partial: true, missing: ["Slabs"], unread: 0, low: false },
  rules: [{ id: "STAIR", counted: 0, assumed: 700, lines: 3 }, { id: "FOOTING", counted: 4000, assumed: 0, lines: 8 }],
  files: [],
  drafts: [{ fileName: "secret-plan.pdf" }], drawings: ["data:image/png;base64,AAAA"],
});
const request = async (more: object = {}) => ({ label: "Villa", days: 30, open: true, withRules: true, rulesVersion: rulebookVersion(await currentRulebook()), result: result(), ...more });
const share = async (role = "admin", more: object = {}) => (await call("POST", MINE, role, await request(more))).body.id as string;
const agree = { rule: "FOOTING", verdict: "agree", name: "Engineer", text: "" };

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(apiGuard);
  app.use(shareRoutes);
  await new Promise<void>((r) => (server = app.listen(0, "127.0.0.1", () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => {
  setRulebookStore(memoryRulebookStore());
  setShareStore((store = memoryShareStore()));
  (CONFIG as any).STEEL_RULES_ACCESS = "admins";
});

describe("making a link", () => {
  it("needs a sign-in; reading it does not", async () => {
    expect((await call("POST", MINE, undefined, await request())).status).toBe(401);
    expect((await call("GET", MINE)).status).toBe(401);
    const made = await call("POST", MINE, "user", await request());
    expect(made.status).toBe(201);
    expect(made.body.id).toMatch(/^[\w-]{32}$/);
    const read = await call("GET", READ(made.body.id));
    expect(read.status).toBe(200);
    expect(read.headers.get("cache-control")).toBe("no-store");
    expect(read.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("keeps the numbers and nothing of the drawings", async () => {
    const view = (await call("GET", READ(await share()))).body as ShareView;
    expect(view.result).toMatchObject({ steelT: 12.5, concreteM3: 80, by_dia: { 12: 9000, 16: 3500 } });
    expect(view.result.items).toEqual([{ item_no: "F-1", description: "Reinforcement steel: footings", quantity: 12.5, unit: "t" }]);
    expect(view.result.steel!.open[0].reason).toBe("sections");
    const stored = JSON.stringify([view.result, (await store.mine("id-admin"))[0].result]);
    for (const gone of ["secret", "base64", "drafts", "notes", "rate", "ids"]) expect(stored, gone).not.toContain(gone);
  });

  it("keeps the market prices of the day it was made, and no rate the browser sent", async () => {
    const prices = memoryPriceStore();
    setMarketPrices(createMarketPriceService(prices, async () => ({})));
    const quote = { country: "EG", material: "rebar" as const, region: "", currency: "EGP", unit: "t" as const, basis: "factory" as const, sourceName: "Paper", sourceUrl: "https://paper.example", publishedOn: today(), day: today(), fetchedAt: new Date() };
    await prices.upsert({ ...quote, price: 40000 });
    const priced = await share("admin", { country: "EG", result: { ...result(), prices: { country: "EG", currency: "EGP", rates: [{ price: 1 }] } } });
    const without = await share();
    await prices.upsert({ ...quote, price: 50000 });
    const { body } = await call("GET", READ(priced));
    expect(body.result.items[0]).toMatchObject({ rate: 40000, amount: 500000, market: { material: "rebar" } });
    expect(body.result.prices).toMatchObject({ country: "EG", currency: "EGP", rates: [{ price: 40000, sourceName: "Paper", publishedOn: today() }] });
    expect((await call("GET", READ(without))).body.result).not.toHaveProperty("prices");
    setMarketPrices(undefined);
  });

  it("shows file names and a bar per rule only when they were chosen", async () => {
    const r = result();
    const chosen = { ...r, files: ["plan.pdf"], rules: [{ ...r.rules[1], example: { note: "F1: T12-200", working: "1500 / 200 × 2 m", kg: 13.3 } }] };
    const view = (await call("GET", READ(await share("admin", { result: chosen })))).body as ShareView;
    expect(view.result.files).toEqual(["plan.pdf"]);
    expect(view.rules!.find((x) => x.id === "FOOTING")!.weight!.example!.note).toBe("F1: T12-200");
  });

  it("never drops the partial label while steel is open or assumed", async () => {
    const view = (await call("GET", READ(await share("admin", { result: { ...result(), partial: false } })))).body as ShareView;
    expect(view.result.partial).toBe(true);
  });

  it("refuses what it cannot use", async () => {
    for (const bad of [{ days: 365 }, { result: null }, { result: { ...result(), steelT: "12" } }, { result: { ...result(), rules: [{ id: "NOPE", counted: 1, assumed: 0, lines: 1 }] } }, { result: { ...result(), by_dia: { "<b>": 1 } } }])
      expect((await call("POST", MINE, "admin", await request(bad))).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
  });

  it("has a limit per person", async () => {
    const one = await share();
    const full = (await store.get(one))!;
    for (let i = 1; i < MAX_SHARES; i++) await store.create({ ...full, _id: `x${i}` });
    expect((await call("POST", MINE, "admin", await request())).body.code).toBe("tooMany");
  });
});

describe("the steel rules on a link", () => {
  it("come from admins only: others may not see them, so they cannot pass them on", async () => {
    const forUser = (await call("GET", READ(await share("user")))).body as ShareView;
    expect(forUser.rules).toBeNull();
    expect(JSON.stringify(forUser)).not.toContain("FOOTING");
    (CONFIG as any).STEEL_RULES_ACCESS = "users";
    expect(((await call("GET", READ(await share("user")))).body as ShareView).rules).not.toBeNull();
  });

  it("lists every rule awaiting confirmation, the heaviest first, in the reader's language and without names", async () => {
    await saveRuleEdit("STARTER", { settings: { starterDiameters: 60 } }, { id: "1", name: "Secret Admin" });
    const id = await share();
    const view = (await call("GET", READ(id))).body as ShareView;
    expect(view.rules!.slice(0, 2).map((r) => r.id)).toEqual(["FOOTING", "STAIR"]);
    expect(view.rules!.every((r) => !r.confirmed)).toBe(true);
    expect(view.rules!.find((r) => r.id === "STARTER")).toMatchObject({ weight: null });
    expect(JSON.stringify(view)).not.toContain("Secret Admin");
    expect(JSON.stringify(await store.get(id))).not.toContain("Secret Admin");
    expect(((await call("GET", `${READ(id)}?lang=de`)).body as ShareView).rules![0].title).toBe("Fundamentbewehrung");
  });

  it("stay as they were when the takeoff was shared, and the page says that they changed since", async () => {
    const id = await share();
    await saveRuleEdit("STARTER", { settings: { starterDiameters: 60 } }, { id: "1", name: "A" });
    const view = (await call("GET", READ(id))).body as ShareView;
    expect(view.rulesChanged).toBe(true);
    expect(view.rules!.find((r) => r.id === "STARTER")!.settings[0].value).toBe(100);
  });

  it("must be the ones the takeoff was calculated with", async () => {
    expect((await call("POST", MINE, "admin", await request({ rulesVersion: "old" }))).body.code).toBe("rulesChanged");
  });
});

describe("answers", () => {
  it("stay with the link, in order, and change no rule", async () => {
    const id = await share();
    const before = rulebookVersion(await currentRulebook());
    await call("POST", `${READ(id)}/answers`, undefined, agree);
    const r = await call("POST", `${READ(id)}/answers`, undefined, { rule: "STAIR", verdict: "change", name: " Engineer ", text: "Use 20 %" });
    expect(r.status).toBe(201);
    expect(r.body.answers.map((a: any) => [a.rule, a.verdict, a.name, a.text])).toEqual([["FOOTING", "agree", "Engineer", ""], ["STAIR", "change", "Engineer", "Use 20 %"]]);
    expect(rulebookVersion(await currentRulebook())).toBe(before);
    expect((await call("GET", MINE, "admin")).body.shares[0].answers).toBe(2);
  });

  it("need a name, and words unless a rule is agreed to", async () => {
    const id = await share();
    for (const bad of [{ ...agree, name: " " }, { ...agree, rule: null }, { ...agree, verdict: "change" }, { ...agree, verdict: "confirmed" }, { ...agree, rule: "NOPE" }])
      expect((await call("POST", `${READ(id)}/answers`, undefined, bad)).status, JSON.stringify(bad)).toBe(400);
    expect((await call("POST", `${READ(id)}/answers`, undefined, { rule: null, verdict: "comment", name: "A", text: "Looks low" })).status).toBe(201);
  });

  it("are refused on a link for reading, on rules that are not shown, and when it is full", async () => {
    const closed = await share("admin", { open: false });
    expect((await call("POST", `${READ(closed)}/answers`, undefined, agree)).status).toBe(403);
    expect((await call("POST", `${READ(await share("user"))}/answers`, undefined, agree)).status).toBe(400);
    const id = await share();
    for (let i = 0; i < MAX_ANSWERS; i++) await store.answer(id, { ...agree, rule: "FOOTING", verdict: "agree", at: new Date() });
    expect((await call("POST", `${READ(id)}/answers`, undefined, agree)).body.code).toBe("full");
  });
});

describe("the end of a link", () => {
  it("comes when its maker stops it, and nobody else can", async () => {
    const id = await share("user");
    expect((await call("DELETE", `${MINE}/${id}`, "admin")).status).toBe(404);
    expect((await call("GET", MINE, "admin")).body.shares).toEqual([]);
    expect((await call("DELETE", `${MINE}/${id}`, "user")).body.shares).toEqual([]);
    expect((await call("GET", READ(id))).status).toBe(404);
  });

  it("comes with its time, its project or its maker's account", async () => {
    const old = await share();
    const kept = (await store.get(old))!;
    await store.create({ ...kept, _id: "a".repeat(32), expiresAt: new Date(Date.now() - 1000) });
    expect((await call("GET", READ("a".repeat(32)))).status).toBe(404);
    expect((await call("POST", `${READ("a".repeat(32))}/answers`, undefined, agree)).status).toBe(404);
    const ofProject = await share("admin", { projectId: "p1" });
    expect(await removeSharesOf({ projectId: "p1" })).toBe(1);
    expect((await call("GET", READ(ofProject))).status).toBe(404);
    expect((await call("GET", READ(old))).status).toBe(200);
    await removeSharesOf({ userId: "id-admin" });
    expect((await call("GET", READ(old))).status).toBe(404);
  });

  it("looks the same as a link that never was", async () => {
    for (const id of ["x", "a".repeat(32), "%7B%24ne%3A1%7D"]) expect((await call("GET", READ(id))).status).toBe(404);
  });
});

describe("a link of a demo visitor", () => {
  const LINKS = "/api/v1/demo/links";
  const make = async (more: object = {}) => call("POST", LINKS, undefined, { label: "My villa", days: 30, result: result(), ...more });

  it("needs no account, holds the numbers only, and is for reading", async () => {
    const made = await make({ open: true, withRules: true, userId: "id-admin", projectId: "p1" });
    expect(made.status).toBe(201);
    expect(Date.parse(made.body.expiresAt) - Date.now()).toBeGreaterThan(29 * 24 * 3600_000);
    const view = (await call("GET", READ(made.body.id))).body as ShareView;
    expect(view).toMatchObject({ label: "My villa", demo: true, open: false, rules: null, result: { steelT: 12.5, partial: true, files: [] } });
    expect(JSON.stringify(view)).not.toMatch(/secret|base64|FOOTING|stop/);
    expect((await call("POST", `${READ(made.body.id)}/answers`, undefined, agree)).status).toBe(403);
    expect((await call("GET", MINE, "admin")).body.shares).toEqual([]);
  });

  it("counts how often it was opened, and knows the takeoff it came from; reading alone counts nothing", async () => {
    const counted: string[] = [];
    countDemoWith(async (what) => void counted.push(what));
    const run = "0b0e7a52-1111-4222-8333-444455556666";
    const { id } = (await make({ run })).body;
    await call("GET", READ(id));
    expect(await store.get(id)).toMatchObject({ views: 0, demo: { run } });
    const view = (link: string) => fetch(`${base}${READ(link)}/views`, { method: "POST" });
    expect([(await view(id)).status, (await view(id)).status, (await view("y".repeat(32))).status]).toEqual([204, 204, 404]);
    const kept = (await store.get(id))!;
    expect(kept.views).toBe(2);
    expect(kept.lastViewedAt!.getTime()).toBeGreaterThan(Date.now() - 5000);
    expect(counted).toEqual(["links", "views", "views"]);
    // the page of a review link is not counted
    const review = await share();
    await view(review);
    expect((await store.get(review))!.views).toBeUndefined();
    expect(counted).toHaveLength(3);
    // the reader is told nothing of it
    expect(JSON.stringify((await call("GET", READ(id))).body)).not.toMatch(/views|0b0e7a52/);
    for (const bad of ["x", { $ne: 1 }, 5]) expect((await store.get((await make({ run: bad })).body.id))!.demo!.run).toBeUndefined();
  });

  it("is stopped by its key and by nothing else", async () => {
    const { id, stopKey } = (await make()).body;
    expect(JSON.stringify(await store.get(id))).not.toContain(stopKey);
    const stop = (key: unknown) => call("DELETE", `${LINKS}/${id}`, undefined, { stopKey: key });
    for (const wrong of [undefined, "", "x".repeat(32), { $ne: 1 }]) expect((await stop(wrong)).status).toBe(404);
    expect((await call("DELETE", `${MINE}/${id}`, "admin")).status).toBe(404);
    expect((await stop(stopKey)).status).toBe(200);
    expect((await call("GET", READ(id))).status).toBe(404);
    const review = await share();
    expect((await call("DELETE", `${LINKS}/${review}`, undefined, { stopKey: "x".repeat(32) })).status).toBe(404);
  });

  it("gives its BOQ as a PDF and as Excel", async () => {
    const { id } = (await make()).body;
    for (const [name, start] of [["boq.pdf", "%PDF-"], ["boq.xlsx", "PK"]]) {
      const r = await fetch(`${base}${READ(id)}/${name}`);
      expect([r.status, (await r.text()).startsWith(start)], name).toEqual([200, true]);
    }
    expect((await fetch(`${base}${READ("y".repeat(32))}/boq.pdf`)).status).toBe(404);
  });

  it("refuses an empty takeoff, another time, and everything while the demo is off", async () => {
    expect((await make({ days: 3650 })).status).toBe(400);
    expect((await make({ result: { ...result(), items: [] } })).status).toBe(400);
    (CONFIG.DEMO as any).ENABLED = false;
    expect((await make()).status).toBe(503);
    (CONFIG.DEMO as any).ENABLED = true;
  });
});
