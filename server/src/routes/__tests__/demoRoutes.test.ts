import type { Server } from "http";
import type { AddressInfo } from "net";
import AdmZip from "adm-zip";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  process.env.DEMO_MAX_UPLOAD_MB = "1";
  return {
    stored: [] as Array<{ key: string; type: string }>,
    s3Down: false,
    takeoff: vi.fn(),
    zip: vi.fn(),
    pdf: vi.fn(),
  };
});
vi.mock("../../services/amazonS3", () => ({
  uploadFileToS3: async (key: string, _b: Buffer, type: string) => {
    if (h.s3Down) throw new Error("S3 down");
    h.stored.push({ key, type });
    return `https://bucket/${key}`;
  },
}));
vi.mock("../../services/QtoService", () => ({ default: { processMultipleFiles: h.takeoff, processZipFile: h.zip } }));
vi.mock("../../services/PdfTakeoffService", () => ({ default: { processPdfFiles: h.pdf, recomputeFromDrafts: vi.fn() } }));
vi.mock("../../middleware/authMiddleware", () => ({
  authMiddleware: (_req: any, res: any) => res.status(401).json({ message: "Unauthorized" }),
}));

import CONFIG from "../../config";
import { apiGuard } from "../../middleware/apiGuards";
import { jobStore, newJob } from "../../services/qtoJobs";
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

beforeAll(async () => {
  (CONFIG as any).OPENROUTER_API_KEY = "test";
  const app = express();
  app.set("trust proxy", 1);
  app.use(apiGuard);
  app.use(demoRoutes);
  await new Promise<void>((r) => (server = app.listen(0, "127.0.0.1", () => r())));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise((r) => server.close(r)));
beforeEach(() => {
  h.stored.length = 0;
  h.s3Down = false;
  for (const f of [h.takeoff, h.zip, h.pdf]) f.mockReset().mockResolvedValue(RESULT);
});

describe("demo takeoff", () => {
  it("runs without login and keeps the files under demo/", async () => {
    const res = await post("bulk-upload", "dwgFiles", [["Plan 1.dwg", "a"], ["model.rvt", "b"]]);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(RESULT);
    expect(h.takeoff.mock.calls[0][0]).toHaveLength(2);
    expect(h.stored.map((s) => s.key)).toEqual([
      expect.stringMatching(/^demo\/\d{4}-\d\d-\d\d\/[0-9a-f-]{36}\/1-Plan_1\.dwg$/),
      expect.stringMatching(/^demo\/.*\/2-model\.rvt$/),
    ]);
  });

  it("still answers when S3 fails", async () => {
    h.s3Down = true;
    expect((await post("bulk-upload", "dwgFiles", [["a.dxf", "a"]])).status).toBe(200);
  });

  it("refuses other file types and uploads over the size limit", async () => {
    const html = await post("bulk-upload", "dwgFiles", [["page.html", "a"]]);
    expect(html.status).toBe(400);
    const half = Buffer.alloc(700 * 1024);
    const big = await post("bulk-upload", "dwgFiles", [["a.dwg", half], ["b.dwg", half]]);
    expect(big.status).toBe(400);
    expect((await big.json()).message).toMatch(/too large/);
    expect(h.takeoff).not.toHaveBeenCalled();
    expect(h.stored).toEqual([]);
  });

  it("checks a ZIP before opening it", async () => {
    expect((await post("process-zip", "zipFile", [["a.zip", zipOf("notes.txt")]])).status).toBe(400);
    expect((await post("process-zip", "zipFile", [["a.zip", "not a zip"]])).status).toBe(400);
    expect(h.zip).not.toHaveBeenCalled();
    expect((await post("process-zip", "zipFile", [["a.zip", zipOf("plans/a.dwg")]])).status).toBe(200);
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
    expect(await (await fetch(`${base}/api/v1/demo/qto/jobs/${job.jobId}/result`)).json()).toEqual(RESULT);

    const priv = newJob("user-1", "pdf-takeoff", ["private.pdf"]);
    await jobStore().create(priv);
    expect((await fetch(`${base}/api/v1/demo/qto/jobs/${priv._id}`)).status).toBe(404);
    // the dashboard's own routes stay behind the login
    expect((await fetch(`${base}/api/v1/qto/jobs/${job.jobId}`)).status).toBe(401);
  });
});
