import crypto from "crypto";
import path from "path";
import AdmZip from "adm-zip";
import { uploadFileToS3 } from "./amazonS3";
import { Refusal } from "../utils/refusal";
import { isSafeZipEntry, nothingInZip, unsafeZip } from "./zipSafety";

/** Files the demo accepts, with the type they are stored under (never the browser's: the files are public). */
const CONTENT_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".dwg": "application/acad",
  ".dxf": "application/dxf",
  ".rvt": "application/octet-stream",
  ".ifc": "application/octet-stream",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xlsm": "application/vnd.ms-excel.sheet.macroEnabled.12",
  ".csv": "text/csv",
  ".zip": "application/zip",
};

/** An upload to S3 that takes longer than this no longer keeps the demo slot. */
const STORE_TIMEOUT_MS = 5 * 60_000;
const MAX_ZIP_ENTRIES = 500;
const MAX_UNZIPPED_BYTES = 1024 * 1024 * 1024;

export const demoFileKey = (uploadId: string, index: number, fileName: string, now = new Date()): string => {
  const safe = path.basename(fileName).replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(-120);
  return `demo/${now.toISOString().slice(0, 10)}/${uploadId}/${index + 1}-${safe}`;
};

/**
 * Keep the visitor's files in S3 under demo/<date>/<upload id>/. They belong to no user, workspace or
 * project. Storing is best effort: the takeoff works from memory, so an S3 failure is only logged.
 */
export const storeDemoFiles = async (files: Express.Multer.File[]): Promise<string[]> => {
  const uploadId = crypto.randomUUID();
  const stored = await Promise.allSettled(
    files.map(async (f, i) =>
      uploadFileToS3(
        demoFileKey(uploadId, i, f.originalname),
        f.buffer,
        CONTENT_TYPES[path.extname(f.originalname).toLowerCase()] || "application/octet-stream",
      ),
    ),
  );
  return stored.flatMap((r, i) => {
    if (r.status === "fulfilled") return [r.value];
    console.error(`❌ Demo file ${i + 1}/${files.length} was not stored in S3:`, r.reason);
    return [];
  });
};

/** Start storing the files; resolves when that has ended (or taken too long), never rejects. */
export const storingDemoFiles = (files: Express.Multer.File[]): Promise<void> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, STORE_TIMEOUT_MS);
    timer.unref();
    void storeDemoFiles(files).finally(() => {
      clearTimeout(timer);
      resolve();
    });
  });

/** Why a visitor's ZIP can't be opened safely (null: fine). Read from its directory, nothing is unpacked. */
export const zipProblem = (buffer: Buffer): Refusal | null => {
  let entries: AdmZip.IZipEntry[];
  try {
    entries = new AdmZip(buffer).getEntries();
  } catch {
    return new Refusal("zipUnreadable", "The ZIP file could not be opened.");
  }
  if (entries.length > MAX_ZIP_ENTRIES) return new Refusal("zipTooManyFiles", `The ZIP has too many files (max ${MAX_ZIP_ENTRIES}).`, { n: MAX_ZIP_ENTRIES });
  if (!entries.every((e) => isSafeZipEntry(e.entryName))) return unsafeZip();
  // An entry is unpacked up to its declared size; one that declares none has no such cap.
  if (entries.some((e) => !e.isDirectory && e.header.size === 0 && e.header.compressedSize > 2)) {
    return new Refusal("zipDamaged", "The ZIP file is damaged.");
  }
  if (entries.reduce((sum, e) => sum + e.header.size, 0) > MAX_UNZIPPED_BYTES) {
    return new Refusal("zipTooLarge", "The ZIP is too large once unpacked (max 1 GB).");
  }
  if (!entries.some((e) => !e.isDirectory && /\.(dwg|dxf|rvt|ifc|xlsx|xlsm|csv)$/i.test(e.entryName))) {
    return nothingInZip();
  }
  return null;
};
