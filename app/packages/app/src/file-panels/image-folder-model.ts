const PICTURE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

/** The folder of a workspace-relative path, as the host lists it. */
export function folderOf(path: string): string {
  const cut = path.replace(/\\/g, "/").lastIndexOf("/");
  return cut < 0 ? "." : path.slice(0, cut) || "/";
}

function nameOf(path: string): string {
  return path.replace(/\\/g, "/").split("/").pop() ?? path;
}

/** The folder's pictures by name, and where the opened one is among them. */
export function folderPictures(
  entries: readonly { name: string; path: string; kind: string }[],
  opened: string,
): { paths: string[]; index: number } {
  const pictures = entries
    .filter((entry) => entry.kind === "file" && PICTURE.test(entry.name))
    .toSorted((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const index = pictures.findIndex((entry) => entry.name === nameOf(opened));
  return { paths: pictures.map((entry) => entry.path), index: Math.max(0, index) };
}
