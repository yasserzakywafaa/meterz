import path from "path";

/**
 * True when a ZIP entry's name stays inside the folder it is unpacked to. Names come from the
 * uploaded file, so "../x.dxf" or "/etc/x.csv" would point a reader at someone else's file.
 */
export const isSafeZipEntry = (entryName: string): boolean => {
  const name = entryName.replace(/\\/g, "/");
  return !name.includes("\0") && !path.posix.isAbsolute(name) && !/^[a-z]:/i.test(name) && !name.split("/").includes("..");
};

export const UNSAFE_ZIP_MESSAGE = "The ZIP has a file name that points outside the ZIP. Please create it again and retry.";
