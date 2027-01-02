import AdmZip from "adm-zip";
import { Refusal } from "../utils/refusal";
import { isSafeZipEntry, nothingInZip, unsafeZip } from "./zipSafety";

const MAX_ZIP_ENTRIES = 500;
const MAX_UNZIPPED_BYTES = 1024 * 1024 * 1024;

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
