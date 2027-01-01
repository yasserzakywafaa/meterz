/** Files chosen on the new takeoff page, on their way to the project made for them. In memory: a reload drops them. */
let onTheWay: { projectId: string; files: File[] } | null = null;

export const sendFiles = (projectId: string, files: File[]): void => {
  onTheWay = { projectId, files };
};

/** The files for this project, once. */
export const takeFiles = (projectId: string): File[] | null => {
  const files = onTheWay?.projectId === projectId ? onTheWay.files : null;
  onTheWay = null;
  return files;
};
