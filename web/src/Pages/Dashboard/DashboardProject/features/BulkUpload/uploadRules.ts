/** Which files a takeoff takes, and how they are split: PDF drawings are read one way, DWG files and models another. Pure functions, no React. */

import type { TakeoffKind } from "./store/progress";

const TYPES = /\.(dwg|dxf|zip|pdf|rvt|ifc|xlsx|xlsm|csv)$/i;
const isPdf = (name: string) => /\.pdf$/i.test(name);
export const isZip = (name: string) => /\.zip$/i.test(name);
const isSchedule = (name: string) => /\.(xlsx|xlsm|csv)$/i.test(name);
/** Revit / IFC models are large, and are read on the server without Revit. */
const isModel = (name: string) => /\.(rvt|ifc)$/i.test(name);

export const MAX_FILE_MB = 100;
const MAX_MODEL_MB = 500;
const MB = 1024 * 1024;

export interface UploadLimits {
  /** files of one takeoff */
  maxFiles: number;
  /** bar schedules (spreadsheets) on top of `maxFiles`; without it they count as files */
  maxSchedules?: number;
  /** of them PDF drawings */
  maxPdfs?: number;
  /** each PDF */
  maxPdfMB?: number;
  /** all files together */
  maxTotalMB?: number;
}

/** A reason in words the app has in every language: `bulkUpload.errors.<code>`. */
export interface UploadProblem {
  code: "fileType" | "fileSize" | "duplicate" | "zipAlone" | "tooManyFiles" | "tooManySchedules" | "tooManyPdfs" | "uploadTooLarge";
  params: Record<string, string | number>;
}

type Named = { name: string; size: number };

export const kindOf = (name: string): TakeoffKind => (isPdf(name) ? "pdf" : "cad");

/** The files that can be added to the ones already there, and why the others cannot. */
export const acceptFiles = <T extends Named>(staged: Named[], files: T[], limits: UploadLimits): { added: T[]; problems: UploadProblem[] } => {
  const added: T[] = [];
  const problems: UploadProblem[] = [];
  const once = (code: UploadProblem["code"], params: UploadProblem["params"]) => {
    if (!problems.some((p) => p.code === code)) problems.push({ code, params });
  };
  const tooLarge = (all: Named[], file: T) => !!limits.maxTotalMB && all.reduce((sum, f) => sum + f.size, file.size) > limits.maxTotalMB * MB;
  for (const file of files) {
    const all = [...staged, ...added];
    // a ZIP may hold a model
    const mb = isModel(file.name) || isZip(file.name) ? MAX_MODEL_MB : isPdf(file.name) ? (limits.maxPdfMB ?? MAX_FILE_MB) : MAX_FILE_MB;
    const cad = all.filter((f) => !isPdf(f.name));
    if (!TYPES.test(file.name)) problems.push({ code: "fileType", params: { file: file.name } });
    else if (file.size > mb * MB) problems.push({ code: "fileSize", params: { file: file.name, mb } });
    else if (all.some((f) => f.name === file.name)) problems.push({ code: "duplicate", params: { file: file.name } });
    else if (!isPdf(file.name) && cad.length && (isZip(file.name) || isZip(cad[0].name))) once("zipAlone", {});
    else if (limits.maxSchedules && isSchedule(file.name)) {
      if (all.filter((f) => isSchedule(f.name)).length >= limits.maxSchedules) once("tooManySchedules", { n: limits.maxSchedules });
      else if (tooLarge(all, file)) once("uploadTooLarge", { mb: limits.maxTotalMB! });
      else added.push(file);
    } else if (all.filter((f) => !limits.maxSchedules || !isSchedule(f.name)).length >= limits.maxFiles) once("tooManyFiles", { n: limits.maxFiles });
    else if (limits.maxPdfs && isPdf(file.name) && all.filter((f) => isPdf(f.name)).length >= limits.maxPdfs) once("tooManyPdfs", { n: limits.maxPdfs });
    else if (tooLarge(all, file)) once("uploadTooLarge", { mb: limits.maxTotalMB! });
    else added.push(file);
  }
  return { added, problems };
};

/** The files by how they are read; a kind without files is left out. */
export const byKind = <T extends Named>(files: T[]): { kind: TakeoffKind; files: T[] }[] =>
  (["pdf", "cad"] as const).map((kind) => ({ kind, files: files.filter((f) => kindOf(f.name) === kind) })).filter((g) => g.files.length);

const MAX_NAME = 80;
/** A project named after its drawings: what the file names have in common, else the first one and how many more. "" when there is nothing to go by. */
export const projectNameFrom = (fileNames: string[]): string => {
  const names = fileNames.map((n) => n.replace(/\.[^.]+$/, "").replace(/[\s_]+/g, " ").trim()).filter(Boolean);
  if (!names.length) return "";
  const cut = (s: string) => (s.length > MAX_NAME ? `${s.slice(0, MAX_NAME - 1).trimEnd()}…` : s);
  if (names.length === 1) return cut(names[0]);
  // whole words only: "Villa 12 S-101" and "Villa 12 S-102" have "Villa 12" in common
  const words = names.map((n) => n.split(" "));
  let n = 0;
  while (words.every((w) => w.length > n && w[n].toLowerCase() === words[0][n].toLowerCase())) n++;
  const common = words[0].slice(0, n).join(" ").replace(/[\s\-–,.(]+$/, "");
  return /\p{L}{3,}/u.test(common) ? cut(common) : cut(`${names[0].slice(0, MAX_NAME - 6)} + ${names.length - 1}`);
};
