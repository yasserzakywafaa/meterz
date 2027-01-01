import type { Server } from "http";
import type { AddressInfo } from "net";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Signed in as the role in the x-role header; nobody without it.
vi.mock("../../middleware/authMiddleware", () => ({
  authMiddleware: (req: any, res: any, next: any) => {
    const role = req.get("x-role");
    if (!role) return res.status(401).json({ message: "Unauthorized" });
    req.user = { _id: `id-${role}`, role, name: { givenName: "Sam", familyName: role }, email: "sam@example.com" };
    next();
  },
}));
vi.mock("../../services/amazonS3", () => ({ uploadFileToS3: async () => "" }));

import CONFIG from "../../config";
import { apiGuard } from "../../middleware/apiGuards";
import { memoryRulebookStore, readEdits, setRulebookStore } from "../../services/steelTakeoff/rulebookEdits";
import dashboardRoutes from "../dashboardRoutes";
import demoRoutes from "../demoRoutes";

let server: Server;
let base = "";
const PAGE = "/api/v1/dashboard/steel-rulebook";
const RULE = (id: string) => `/api/v1/dashboard/admin/steel-rulebook/rules/${id}`;
const call = (method: string, path: string, role?: string, body?: unknown) =>
  fetch(base + path, { method, headers: { "Content-Type": "application/json", ...(role ? { "x-role": role } : {}) }, body: body ? JSON.stringify(body) : undefined });

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use(apiGuard);
  app.use(dashboardRoutes);
  app.use(demoRoutes);
  await new Promise<void>((r) => (server = app.listen(0, "127.0.0.1", () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => void server.close());
beforeEach(() => {
  setRulebookStore(memoryRulebookStore());
  (CONFIG as any).STEEL_RULES_ACCESS = "admins";
});

describe("who may see the steel rules", () => {
  it("admins and super admins, nobody else", async () => {
    expect((await call("GET", PAGE)).status).toBe(401);
    for (const path of [PAGE, PAGE.toUpperCase().replace("API/V1", "api/v1"), `${PAGE}/`]) expect((await call("GET", path, "user")).status, path).toBe(403);
    for (const role of ["admin", "super_admin"]) {
      const r = await call("GET", `${PAGE}?lang=de`, role);
      expect(r.status).toBe(200);
      const page = await r.json();
      expect(page.canEdit).toBe(true);
      expect(page.topics.find((t: any) => t.id === "columns").title).toBe("Stützen");
    }
  });
  it("is closed by default", () => expect(process.env.STEEL_RULES_ACCESS).toBeUndefined());
  it("opening it lets users read, without the names, and still not change anything", async () => {
    await call("PUT", RULE("FOOTING"), "admin", { confirmed: true });
    (CONFIG as any).STEEL_RULES_ACCESS = "users";
    const r = await call("GET", PAGE, "user");
    expect(r.status).toBe(200);
    const text = await r.text();
    expect(JSON.parse(text).canEdit).toBe(false);
    expect(text).not.toContain("Sam");
    expect((await call("GET", PAGE)).status).toBe(401);
    expect((await call("PUT", RULE("FOOTING"), "user", { confirmed: false })).status).toBe(403);
  });
});

describe("who may change them", () => {
  it("not a user, not a visitor", async () => {
    expect((await call("PUT", RULE("FOOTING"), undefined, { confirmed: true })).status).toBe(401);
    expect((await call("PUT", RULE("FOOTING"), "user", { confirmed: true })).status).toBe(403);
    expect(await readEdits()).toEqual({ rules: {}, settings: {} });
  });
  it.each(["admin", "super_admin"])("%s, and the answer shows the change with who and when", async (role) => {
    const r = await call("PUT", RULE("FOOTING"), role, { confirmed: true, settings: { barCount: "round_up_plus_one" } });
    expect(r.status).toBe(200);
    const rule = (await r.json()).topics.find((t: any) => t.id === "footings").rules[0];
    expect(rule).toMatchObject({ confirmed: true, standard: { confirmed: false }, edited: { confirmed: { by: `Sam ${role}` } } });
    expect((await readEdits()).rules.FOOTING?.confirmed?.updatedBy.id).toBe(`id-${role}`);
  });
  it("a wrong value is refused with its reason", async () => {
    const r = await call("PUT", RULE("BEAM-TOP"), "admin", { settings: { topExtension_m: 50 } });
    expect(r.status).toBe(400);
    expect((await r.json()).message).toContain("must be between 0 and 5 m");
  });
});

describe("a change reaches the takeoff", () => {
  const draft = {
    fileName: "plan.pdf", model: null, warnings: [],
    pages: [{
      pageIndex: 0, pageNumber: 1, widthPt: 800, heightPt: 600, printScaleFactor: null, isVector: true, sheetType: "plan", title: "", views: [], polygons: [], elements: [],
      meshReinforcement: [], rebarSchedule: [], tagDimensions: [], warnings: [],
      rebar: {
        schedules: [], shape_codes: [], notes: {},
        views: [{
          view_id: "v1", title: "FIRST FLOOR PLAN", scale: null, thickness: [], marks: { footing: [], column: [], slab: [] }, levels: [], mesh: [], counted: [], beams: [], slab: null, unread: [],
          sets: [{ text: "T12-200", dia: 12, grade: "T", spacing: 200, bbox: [0, 0, 1, 1], both_faces: false, length_mm: 1000, width_mm: 2400, width_from: "arrow", stair: false }],
        }],
      },
    }],
  };
  const recompute = async (path: string, role?: string) => {
    const body = new FormData();
    body.append("drafts", JSON.stringify([draft]));
    // what a request claims about the rules is ignored
    body.append("options", JSON.stringify({ steelRulebook: { rules: [], settings: {}, edited: [] } }));
    const r = await fetch(base + path, { method: "POST", body, headers: role ? { "x-role": role } : {} });
    expect(r.status, path).toBe(200);
    return (await r.json()).steel.total_kg as number;
  };
  it("of signed-in users and of the demo, and goes away with it", async () => {
    const both = async () => [await recompute("/api/v1/qto/pdf-takeoff/recompute", "user"), await recompute("/api/v1/demo/qto/pdf-takeoff/recompute")];
    for (const kg of await both()) expect(kg).toBeCloseTo(12 * 0.888, 9);
    await call("PUT", RULE("ADD-SET"), "admin", { settings: { barCount: "round_up_plus_one" } });
    for (const kg of await both()) expect(kg).toBeCloseTo(13 * 0.888, 9);
    await call("PUT", RULE("ADD-SET"), "admin", { settings: { barCount: null } });
    for (const kg of await both()) expect(kg).toBeCloseTo(12 * 0.888, 9);
  });
});
