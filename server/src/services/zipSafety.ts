import path from "path";
import { Refusal } from "../utils/refusal";

/**
 * True when a ZIP entry's name stays inside the folder it is unpacked to. Names come from the
 * uploaded file, so "../x.dxf" or "/etc/x.csv" would point a reader at someone else's file.
 */
export const isSafeZipEntry = (entryName: string): boolean => {
  const name = entryName.replace(/\\/g, "/");
  return !name.includes("\0") && !path.posix.isAbsolute(name) && !/^[a-z]:/i.test(name) && !name.split("/").includes("..");
};

export const unsafeZip = () =>
  new Refusal("zipUnsafe", "The ZIP has a file name that points outside the ZIP. Please create it again and retry.");
export const nothingInZip = () =>
  new Refusal("zipNothing", "The ZIP has no DWG/DXF drawings, Revit/IFC models or bar schedules in it. Upload PDFs directly, without a ZIP.");
