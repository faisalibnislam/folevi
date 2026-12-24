/** Hands a file to the browser's downloads: the way to keep one that can't go into a note. */
export function saveToDownloads(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  // The download reads the address after the click: let go of it (and the bytes it holds) a while later.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
