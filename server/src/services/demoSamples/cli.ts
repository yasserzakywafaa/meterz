/**
 * The sample drawings of the demo (index.ts), from a folder outside the repository:
 *
 *   yarn samples:build <folder>     <folder>/<id>/*.pdf + <folder>/<id>/answers/*.json → <folder>/<id>/result.json.gz
 *   yarn samples:publish <folder>   uploads LICENSE.txt, the PDFs and the results to S3 (HOST_AWS_*)
 *
 * `build` runs the usual PDF takeoff in replay mode: what the vision model would be asked is answered from
 * the files in answers/, so it costs nothing and always gives the same result. It stops when an answer is missing.
 */
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import "dotenv/config";
import { LICENCE_FILE, RESULT_FILE, SAMPLES, sampleKey } from "./index";

const [, , command, folder] = process.argv;

const build = async () => {
  const { processPdfFiles } = await import("../PdfTakeoffService");
  for (const { id, files } of SAMPLES) {
    const from = path.join(folder, id);
    const replay = fs.mkdtempSync(path.join(os.tmpdir(), "sample_"));
    try {
      fs.cpSync(path.join(from, "answers"), path.join(replay, "answers"), { recursive: true });
      process.env.PDF_TAKEOFF_REPLAY_DIR = replay;
      const result = await processPdfFiles(files.map((f) => ({ originalname: f, buffer: fs.readFileSync(path.join(from, f)) }) as Express.Multer.File), {}, {});
      const asked = path.join(replay, "requests");
      if (fs.existsSync(asked)) throw new Error(`${id}: no answer for ${fs.readdirSync(asked).join(", ")}`);
      const failed = result.fileResults.filter((f) => !f.qtoResult.success).map((f) => f.fileName);
      if (failed.length) throw new Error(`${id}: not read: ${failed.join(", ")}`);
      fs.writeFileSync(path.join(from, RESULT_FILE), zlib.gzipSync(JSON.stringify({ ...result, sample: id, pdfTakeoff: { ...result.pdfTakeoff, model: "none: prepared in advance" } }), { level: 9 }));
      console.log(`${id}: ${result.totalSteel.weight_tonnes} t steel, ${result.totalConcrete.volume_m3} m³ concrete, ${result.mergedBoq.items.length} BOQ lines`);
    } finally {
      fs.rmSync(replay, { recursive: true, force: true });
    }
  }
};

const publish = async () => {
  const { getS3 } = await import("../amazonS3");
  const s3 = getS3();
  const put = async (contentType: string, ...parts: string[]) => {
    const { key } = await s3.upload({ key: sampleKey(...parts), scope: "assets", body: fs.readFileSync(path.join(folder, ...parts)), contentType });
    console.log(`s3://${s3.bucket}/${key}`);
  };
  await put("text/plain; charset=utf-8", LICENCE_FILE);
  for (const { id, files } of SAMPLES) {
    for (const f of files) await put("application/pdf", id, f);
    await put("application/gzip", id, RESULT_FILE);
  }
};

const run = { build, publish }[command];
if (!run || !folder) {
  console.error("Usage: yarn samples:build <folder> | yarn samples:publish <folder>");
  process.exit(2);
}
run().then(() => process.exit(0), (e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
