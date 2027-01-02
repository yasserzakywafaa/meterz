/**
 * Sample drawings for people who want to try the demo without drawings of their own. The PDFs are a real
 * project under an open licence, never a client's. They and the takeoff made of them in advance are on S3
 * with the shared files (`<assets prefix>/samples/`), not in the repository:
 *
 *   samples/LICENSE.txt
 *   samples/<id>/result.json.gz    the takeoff, as a PDF job gives it
 *   samples/<id>/<file>.pdf
 *
 * Opening a sample reads a file: nothing is taken off again and no AI is asked. A sample that is not on S3
 * is not offered. `yarn samples:build` and `yarn samples:publish` make and upload the files.
 */
import fs from "fs";
import path from "path";
import CONFIG from "../../config";
import { getS3 } from "../amazonS3";

export const SAMPLE_SOURCE = {
  title: "G+4 Story Building: Structural Design & Analysis",
  author: "Zia Bakhteyari",
  url: "https://github.com/Zia123456/G-4-Story-Building-Etabs-Safe-AutoCad-",
  licence: "MIT License",
  copyright: "Copyright (c) 2026 Zia Bakhteyari",
} as const;

const FLOOR = ["07 Floor formwork plan.pdf", "08 Slab bars plan.pdf", "09 Beam schedule.pdf"];
export const SAMPLES = [
  { id: "clear", files: FLOOR },
  {
    id: "complex",
    files: [
      "02 Foundation plan and column layout.pdf", "03 Foundation bottom bars X.pdf", "04 Foundation top bars X.pdf",
      "05 Foundation bottom bars Y.pdf", "06 Foundation top bars Y.pdf", ...FLOOR, "10 Column bars.pdf",
      "11 Frame F-1 CC.pdf", "12 Frame F-1 BB.pdf", "13 Section AA.pdf", "14 Section BB.pdf", "15 Section CC.pdf",
    ],
  },
] as const;
export type SampleId = (typeof SAMPLES)[number]["id"];
export const sampleOf = (id: string) => SAMPLES.find((s) => s.id === id);

export const RESULT_FILE = "result.json.gz";
export const LICENCE_FILE = "LICENSE.txt";
export const sampleKey = (...parts: string[]) => ["samples", ...parts].join("/");

/** One file of the samples. Throws when it is not there. */
let read = async (key: string): Promise<Buffer> =>
  CONFIG.DEMO.SAMPLES_DIR ? fs.promises.readFile(path.join(CONFIG.DEMO.SAMPLES_DIR, key.replace(/^samples\//, ""))) : (await getS3().getObjectBuffer(key, "assets")).body;
/** Tests swap the store. */
export const readSamplesWith = (fn: typeof read) => {
  read = fn;
  results.clear();
};

const KEEP_MS = 60 * 60_000;
const ASK_AGAIN_MS = 60_000;
const results = new Map<string, { at: number; gz: Promise<Buffer | null> }>();

/** The takeoff of a sample, gzipped; null when it is not on S3. Kept in memory: it only changes when it is published again. */
export const sampleResult = async (id: SampleId): Promise<Buffer | null> => {
  const known = results.get(id);
  if (known && Date.now() - known.at < ((await known.gz) ? KEEP_MS : ASK_AGAIN_MS)) return known.gz;
  const gz = read(sampleKey(id, RESULT_FILE)).catch((e) => {
    console.warn(`[Samples] ${id} is not available:`, e instanceof Error ? e.message : e);
    return null;
  });
  results.set(id, { at: Date.now(), gz });
  return gz;
};

export const sampleFile = (id: SampleId, file: string): Promise<Buffer> => read(sampleKey(id, file));
export const sampleLicence = (): Promise<Buffer> => read(sampleKey(LICENCE_FILE));

/** The samples that can be opened now. */
export const listSamples = async () => {
  const there = await Promise.all(SAMPLES.map((s) => sampleResult(s.id)));
  return { source: SAMPLE_SOURCE, samples: SAMPLES.filter((_s, i) => there[i]).map((s) => ({ id: s.id, files: [...s.files] })) };
};
