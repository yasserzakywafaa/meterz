/** Hands a file from the server to the browser's downloads. */
export const saveFile = (data: Blob, name: string): void => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(data);
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
};
