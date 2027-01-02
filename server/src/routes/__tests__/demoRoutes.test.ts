import type { Server } from "http";
import { gzipSync } from "zlib";
import type { AddressInfo } from "net";
import AdmZip from "adm-zip";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  process.env.DEMO_MAX_UPLOAD_MB = "1";
  return {
    stored: [] as Array<{ key: string; type: string }>,
    s3Down: false,
    s3Wait: null as Promise<void> | null,
    takeoff: vi.fn(),
    zip: vi.fn(),
    pdf: vi.fn(),
  };
});
vi.mock("../../services/QtoService", () => ({ default: { processMultipleFiles: h.takeoff, processZipFile: h.zip } }));
vi.mock("../../services/PdfTakeoffService", () => ({ default: { processPdfFiles: h.pdf, recomputeFromDrafts: () => ({ ok: true }), takeoffFile: async () => ({ items: [] }) } }));
vi.mock("../../middleware/authMiddleware", () => ({
  authMiddleware: (_req: any, res: any) => res.status(401).json({ message: "Unauthorized" }),
}));

import CONFIG from "../../config";
import { apiGuard } from "../../middleware/apiGuards";
import { type AiRunRecord, recordAiCall, saveAiRunsWith } from "../../services/ai/run";
import { countDemoWith } from "../../services/demoDays";
import { readSamplesWith } from "../../services/demoSamples";
import { createMarketPriceService, memoryPriceStore, setMarketPrices, today } from "../../services/marketPrices/MarketPriceService";
import { memoryMediaStore, setMediaStore } from "../../services/media";
import { jobStore, newJob } from "../../services/qtoJobs";
import { Refusal } from "../../utils/refusal";
import demoRoutes from "../demoRoutes";

let server: Server;
let base = "";
let visitor = 0;
const RESULT = { success: true, totalSteel: { weight_tonnes: 1 } };

/** Each call is a new visitor unless `ip` is given. */
const post = (path: string, field: string, files: Array<[string, Buffer | string]>, ip = `10.0.0.${++visitor}`) => {
  const body = new FormData();
  files.forEach(([name, data]) => body.append(field, new Blob([data as BlobPart]), name));
  return fetch(`${base}/api/v1/demo/qto/${path}`, { method: "POST", body, headers: { "X-Forwarded-For": ip } });
};
const zipOf = (...names: string[]) => {
  const zip = new AdmZip();
  names.forEach((n) => zip.addFile(n, Buffer.from("x")));
  return zip.toBuffer();
};

const files = memoryMediaStore();
setMediaStore({
  ...files,
  put: async (key, body, type) => {
    if (h.s3Down) throw new Error("S3 down");
    if (key.includes("/files/")) await h.s3Wait;
    await files.put(key, body, type);
    h.stored.push({ key, type });
  },
});

beforeAll(async () => {
  (CONFIG as any).OPENROUTER_API_KEY = "test";
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json());
  app.use(apiGuard);
  app.use(demoRoutes);
  await new Promise<void>((r) => (server = app.listen(0, "127.0.0.1", () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => {
  h.stored.length = 0;
  h.s3Down = false;
  h.s3Wait = null;
  for (const f of [h.takeoff, h.zip, h.pdf]) f.mockReset().mockResolvedValue(RESULT);
});

describe("demo takeoff", () => {
  it("runs without login and keeps the files under demo/", async () => {
    const res = await post("bulk-upload", "dwgFiles", [["Plan 1.dwg", "a"], ["model.rvt", "b"]]);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject(RESULT);
    expect(h.takeoff.mock.calls[0][0]).toHaveLength(2);
    expect(h.stored.map((s) => s.key).sort()).toEqual([
      expect.stringMatching(/^demo\/\d{4}-\d\d-\d\d\/[0-9a-f-]{36}\/files\/1-Plan_1\.dwg$/),
      expect.stringMatching(/^demo\/.*\/files\/2-model\.rvt$/),
      expect.stringMatching(/^demo\/.*\/result\.json\.gz$/),
    ]);
    // one takeoff, one folder
    expect(new Set(h.stored.map((s) => s.key.split("/").slice(0, 3).join("/"))).size).toBe(1);
  });

  it("leaves a record for the admin pages, also without AI and when it failed, and never a file name", async () => {
    const kept: AiRunRecord[] = [];
    saveAiRunsWith(async (r) => void kept.push(r));
    h.takeoff.mockResolvedValueOnce({ totalSteel: { weight_tonnes: 2.5 }, totalConcrete: { volume_m3: 40 }, steelGaps: [{ group: "Columns" }] });
    const { runId } = await (await post("bulk-upload", "dwgFiles", [["Secret villa.dwg", "a"], ["Secret bars.XLSX", "b"]])).json();
    expect(kept).toMatchObject([{ _id: runId, surface: "demo", kind: "cad", files: 2, types: ["dwg", "xlsx"], failed: false, usd: 0, calls: [], found: { steelT: 2.5, partial: true, concreteM3: 40 } }]);
    h.takeoff.mockRejectedValueOnce(new Error("no"));
    await post("bulk-upload", "dwgFiles", [["Secret villa.dwg", "a"]]);
    expect(kept[1]).toMatchObject({ failed: true, types: ["dwg"] });
    expect(kept[1].found).toBeUndefined();
    h.pdf.mockImplementationOnce(async () => {
      recordAiCall({ pass: "view_labels", model: "a/b", tokensIn: 900, tokensOut: 100, tokensThinking: 40, usd: 0.02, ms: 5, stored: false, ok: true });
      return RESULT;
    });
    const { job } = await (await post("pdf-takeoff", "pdfFiles", [["Secret plan.pdf", "a"]])).json();
    await vi.waitFor(() => expect(kept[2]).toMatchObject({ jobId: job.jobId, usd: 0.02, calls: [{ model: "a/b", tokensIn: 900, tokensOut: 100 }] }));
    // the job ends just after its record is kept
    await vi.waitFor(async () => expect((await (await fetch(`${base}/api/v1/demo/qto/jobs/${job.jobId}/result`)).json()).runId).toBe(kept[2]._id));
    expect(JSON.stringify(kept)).not.toMatch(/secret/i);
    saveAiRunsWith(async () => undefined);
  });

  it("counts a visit of the page for the day, and nothing about the visitor", async () => {
    const counted: unknown[][] = [];
    countDemoWith(async (...what) => void counted.push(what));
    expect((await fetch(`${base}/api/v1/demo/visits`, { method: "POST" })).status).toBe(204);
    expect(counted).toEqual([["visits", new Date().toISOString().slice(0, 10)]]);
  });

  it("prices a BOQ without login, and leaves it as it is when there are no prices", async () => {
    const ask = async (body: object) => {
      const r = await fetch(`${base}/api/v1/demo/qto/price-boq`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      return { status: r.status, body: (await r.json()) as any };
    };
    const items = [{ item_no: "1", description: "Reinforced concrete in beams", quantity: 2, unit: "m³", notes: "" }];
    const prices = memoryPriceStore();
    setMarketPrices(createMarketPriceService(prices, async () => ({})));
    await prices.upsert({ country: "EG", material: "ready_mix_concrete", region: "", price: 2500, currency: "EGP", unit: "m3", basis: "delivered", sourceName: "Mixer", sourceUrl: "https://mixer.example", publishedOn: today(), day: today(), fetchedAt: new Date() });
    expect((await ask({ items, country: "EG" })).body).toMatchObject({ items: [{ rate: 2500, amount: 5000 }], prices: { rates: [{ sourceName: "Mixer" }] }, countries: expect.arrayContaining(["EG", "SA"]) });
    expect((await ask({ items, country: "??" })).body).toMatchObject({ items, prices: null });
    expect((await ask({ items: "x", country: "EG" })).status).toBe(400);
    setMarketPrices(undefined);
  });

  it("opens a sample without a takeoff, and offers only samples that are there", async () => {
    const asked: string[] = [];
    readSamplesWith(async (key) => {
      asked.push(key);
      if (key.startsWith("samples/complex")) throw new Error("NoSuchKey");
      return key.endsWith(".gz") ? gzipSync(JSON.stringify({ sample: "clear" })) : Buffer.from("%PDF");
    });
    const get = (path: string) => fetch(`${base}/api/v1/demo/samples${path}`);
    const list = await (await get("")).json();
    expect(list.samples).toEqual([{ id: "clear", files: expect.arrayContaining(["09 Beam schedule.pdf"]) }]);
    expect(list.source).toMatchObject({ licence: "MIT License", url: expect.stringContaining("github.com") });
    expect(await (await get("/clear/result")).json()).toEqual({ sample: "clear" });
    expect((await get("/complex/result")).status).toBe(404);
    const pdf = await get("/clear/files/1");
    expect([pdf.status, pdf.headers.get("content-type")]).toEqual([200, "application/pdf"]);
    for (const path of ["/clear/files/4", "/clear/files/0", "/clear/files/..%2F..%2Flogo", "/__proto__/result", "/other/files/1"]) expect((await get(path)).status).toBe(404);
    expect((await get("/licence")).status).toBe(200);
    expect(asked.every((k) => k.startsWith("samples/"))).toBe(true);
    expect(h.pdf).not.toHaveBeenCalled();
    expect(h.stored).toEqual([]);
  });

  it("reads DWG files and ZIPs in the background too, when the page can follow", async () => {
    const start = async (path: string, field: string, name: string, data: Buffer | string) => {
      const body = new FormData();
      body.append("background", "1");
      body.append(field, new Blob([data as BlobPart]), name);
      const r = await fetch(`${base}/api/v1/demo/qto/${path}`, { method: "POST", body, headers: { "X-Forwarded-For": `10.0.0.${++visitor}` } });
      return { status: r.status, job: ((await r.json()) as any).job };
    };
    const ended = (jobId: string) =>
      vi.waitFor(async () => {
        const { job } = await (await fetch(`${base}/api/v1/demo/qto/jobs/${jobId}`)).json();
        expect(job.status).toMatch(/done|failed/);
        return job;
      });
    const dwg = await start("bulk-upload", "dwgFiles", "مخطط الأساسات.dwg", "drawing");
    expect([dwg.status, dwg.job.kind]).toEqual([202, "cad-takeoff"]);
    // the name is kept as it was typed, the files can be had again, and no answer says where they are
    expect(await ended(dwg.job.jobId)).toMatchObject({ status: "done", files: [{ name: "مخطط الأساسات.dwg", size: 7 }] });
    expect(JSON.stringify(await ended(dwg.job.jobId))).not.toMatch(/demo\/|s3|key/i);
    const file = await fetch(`${base}/api/v1/demo/qto/jobs/${dwg.job.jobId}/files/1`);
    expect([file.status, await file.text(), file.headers.get("cache-control"), file.headers.get("x-content-type-options")]).toEqual([200, "drawing", "private, no-store", "nosniff"]);
    expect(file.headers.get("content-disposition")).toMatch(/^attachment/);
    for (const n of ["2", "0", "..%2F1", "x"]) expect((await fetch(`${base}/api/v1/demo/qto/jobs/${dwg.job.jobId}/files/${n}`)).status).toBe(404);

    h.zip.mockRejectedValueOnce(new Refusal("zipNothing", "nothing in it"));
    const zip = await start("process-zip", "zipFile", "a.zip", zipOf("a.dwg"));
    expect(await ended(zip.job.jobId)).toMatchObject({ status: "failed", code: "zipNothing" });
  });

  it("says so when S3 fails, and keeps the result nowhere else", async () => {
    h.s3Down = true;
    const res = await post("bulk-upload", "dwgFiles", [["a.dxf", "a"]]);
    expect([res.status, (await res.json()).code]).toEqual([503, "notStored"]);
  });

  it("refuses other file types and uploads over the size limit", async () => {
    const html = await post("bulk-upload", "dwgFiles", [["page.html", "a"]]);
    expect(html.status).toBe(400);
    const half = Buffer.alloc(700 * 1024);
    const big = await post("bulk-upload", "dwgFiles", [["a.dwg", half], ["b.dwg", half]]);
    expect(big.status).toBe(400);
    expect(await big.json()).toMatchObject({ message: expect.stringMatching(/too large/), code: "uploadTooLarge", params: { mb: expect.any(Number) } });
    expect(h.takeoff).not.toHaveBeenCalled();
    expect(h.stored).toEqual([]);
  });

  it("checks a ZIP before opening it", async () => {
    expect((await post("process-zip", "zipFile", [["a.zip", zipOf("notes.txt")]])).status).toBe(400);
    expect((await post("process-zip", "zipFile", [["a.zip", "not a zip"]])).status).toBe(400);
    expect(h.zip).not.toHaveBeenCalled();
    expect((await post("process-zip", "zipFile", [["a.zip", zipOf("plans/a.dwg")]])).status).toBe(200);
  });

  it("refuses a ZIP whose file names leave the ZIP", async () => {
    for (const name of ["../../../plan.dxf", "a/../../plan.dxf", "/tmp/aa/plan.dxf", "..\\..\\aa\\plan.dxf"]) {
      // adm-zip cleans names when writing, so put the name in afterwards (same length)
      const raw = zipOf("x".repeat(name.length - 4) + ".dxf").toString("latin1");
      const zip = Buffer.from(raw.split("x".repeat(name.length - 4) + ".dxf").join(name), "latin1");
      const res = await post("process-zip", "zipFile", [["a.zip", zip]]);
      expect([name, res.status]).toEqual([name, 400]);
      expect(await res.json()).toMatchObject({ message: expect.stringMatching(/outside the ZIP/), code: "zipUnsafe" });
      // the dashboard's ZIP route goes through the same check
      const { default: Qto } = await vi.importActual<typeof import("../../services/QtoService")>("../../services/QtoService");
      await expect(Qto.processZipFile({ buffer: zip, originalname: "a.zip" } as any, {} as any)).rejects.toThrow(/outside the ZIP/);
    }
    expect(h.zip).not.toHaveBeenCalled();
  });

  it("takes bar schedules on top of the drawings", async () => {
    const sheets = (n: number): Array<[string, string]> => Array.from({ length: n }, (_, i) => [`bars ${i}.xlsx`, "a"]);
    const plans = (n: number): Array<[string, string]> => Array.from({ length: n }, (_, i) => [`plan ${i}.dwg`, "a"]);
    expect((await post("bulk-upload", "dwgFiles", [["model.rvt", "a"], ...sheets(13)])).status).toBe(200);
    expect((await post("bulk-upload", "dwgFiles", plans(11))).status).toBe(400);
    expect((await post("bulk-upload", "dwgFiles", sheets(21))).status).toBe(400);
  });

  it("holds the place until the files are in S3", async () => {
    let done: () => void = () => undefined;
    h.s3Wait = new Promise<void>((r) => (done = r));
    const dwg = () => post("bulk-upload", "dwgFiles", [["a.dwg", "a"]]);
    expect([(await dwg()).status, (await dwg()).status, (await dwg()).status]).toEqual([200, 200, 503]);
    done();
    await vi.waitFor(async () => expect((await dwg()).status).toBe(200));
  });

  it("applies the off switch and a size cap to recalculating and comparing", async () => {
    const big = Buffer.alloc(46 * 1024 * 1024);
    for (const [path, field] of [["pdf-takeoff/recompute", "drafts"], ["workbook", "drafts"], ["compare-boq", "clientBoq"]]) {
      expect((await post(path, field, [["a.csv", big]])).status).toBe(413);
      CONFIG.DEMO.ENABLED = false;
      expect((await post(path, field, [["a.csv", "a"]])).status).toBe(503);
      CONFIG.DEMO.ENABLED = true;
    }
    // no declared size: cut off at the cap
    let sent = 0;
    const stream = new ReadableStream({
      pull(c) {
        c.enqueue(new Uint8Array(1024 * 1024));
        if (++sent === 100) c.close();
      },
    });
    await expect(
      fetch(`${base}/api/v1/demo/qto/compare-boq`, {
        method: "POST",
        body: stream,
        duplex: "half",
        headers: { "Content-Type": "multipart/form-data; boundary=x" },
      } as RequestInit),
    ).rejects.toThrow();
  });

  it("lets a normal recalculation and comparison through whole", async () => {
    const csv = "Description,Unit,Quantity\n" + "Reinforced concrete to columns,m3,2\n".repeat(20_000);
    const res = await post("compare-boq", "clientBoq", [["boq.csv", csv]]);
    expect(res.status).toBe(200);
    expect((await res.json()).totals.concrete.client).toBe(40_000);

    const body = new FormData();
    body.append("drafts", JSON.stringify([{ fileName: "a.pdf", pages: [], pad: "x".repeat(3_000_000) }]));
    const recompute = await fetch(`${base}/api/v1/demo/qto/pdf-takeoff/recompute`, { method: "POST", body });
    expect(recompute.status).toBe(200);
  });

  it("gives the takeoff as one Excel file, also without drafts", async () => {
    const ask = (drafts: unknown) => {
      const body = new FormData();
      body.append("drafts", JSON.stringify(drafts));
      return fetch(`${base}/api/v1/demo/qto/workbook`, { method: "POST", body });
    };
    const res = await ask([{ fileName: "a.pdf", pages: [] }]);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("spreadsheetml");
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect((await ask([{ nothing: 1 }])).status).toBe(400);
    const body = new FormData();
    body.append("items", JSON.stringify([{ item_no: "1", description: "Reinforced concrete: slabs", quantity: 12, unit: "m³", notes: "" }]));
    const cad = await fetch(`${base}/api/v1/demo/qto/workbook`, { method: "POST", body });
    expect(cad.status).toBe(200);
    expect((await cad.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    const pdf = await fetch(`${base}/api/v1/demo/qto/boq-pdf`, { method: "POST", body });
    expect([pdf.status, pdf.headers.get("content-type"), (await pdf.text()).slice(0, 5)]).toEqual([200, "application/pdf", "%PDF-"]);
  });

  it("caps what one visitor can start", async () => {
    const codes: number[] = [];
    for (let i = 0; i < CONFIG.DEMO.TAKEOFFS_PER_HOUR + 1; i++) {
      codes.push((await post("bulk-upload", "dwgFiles", [["a.dwg", "a"]], "10.9.9.9")).status);
    }
    expect(codes).toEqual([...Array(CONFIG.DEMO.TAKEOFFS_PER_HOUR).fill(200), 429]);
  });

  it("limits how many run at once, and frees the place after a failure", async () => {
    let fail: (e: Error) => void = () => undefined;
    h.takeoff.mockImplementation(() => new Promise((_, reject) => (fail = reject)));
    h.pdf.mockImplementation(() => new Promise(() => undefined)); // one PDF job that keeps its place
    expect((await post("pdf-takeoff", "pdfFiles", [["a.pdf", "a"]])).status).toBe(202);
    const running = post("bulk-upload", "dwgFiles", [["a.dwg", "a"]]);
    await vi.waitFor(() => expect(h.takeoff).toHaveBeenCalled());
    expect((await post("bulk-upload", "dwgFiles", [["b.dwg", "a"]])).status).toBe(503);
    fail(new Error("parser: /tmp/secret/path"));
    const failed = await running;
    expect(failed.status).toBe(500);
    expect((await failed.json()).message).not.toMatch(/secret/);
    h.takeoff.mockResolvedValue(RESULT);
    expect((await post("bulk-upload", "dwgFiles", [["b.dwg", "a"]])).status).toBe(200);
  });

  it("serves a PDF job's progress and result, but never a signed-in user's job", async () => {
    const { job } = await (await post("pdf-takeoff", "pdfFiles", [["a.pdf", "a"]])).json();
    await vi.waitFor(async () => {
      const r = await fetch(`${base}/api/v1/demo/qto/jobs/${job.jobId}`);
      expect((await r.json()).job.status).toBe("done");
    });
    expect(await (await fetch(`${base}/api/v1/demo/qto/jobs/${job.jobId}/result`)).json()).toMatchObject(RESULT);

    const priv = newJob({ userId: "user-1", kind: "pdf-takeoff", fileNames: ["private.pdf"], folder: (id) => `users/user-1/takeoffs/${id}` });
    await jobStore().create(priv);
    expect((await fetch(`${base}/api/v1/demo/qto/jobs/${priv._id}`)).status).toBe(404);
    // the dashboard's own routes stay behind the login
    expect((await fetch(`${base}/api/v1/qto/jobs/${job.jobId}`)).status).toBe(401);
  });
});
