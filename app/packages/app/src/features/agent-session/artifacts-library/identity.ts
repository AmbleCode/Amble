function normalizedPath(value: string): string {
  const path = value.replace(/\\/g, "/");
  let prefix = /^[A-Za-z]:\//.exec(path)?.[0] ?? "";
  if (!prefix && path.startsWith("/")) prefix = "/";
  if (path.startsWith("//")) prefix = "//";
  const segments: string[] = [];
  for (const segment of path.slice(prefix.length).split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (segments.length && segments.at(-1) !== "..") segments.pop();
      else if (!prefix) segments.push(segment);
    } else segments.push(segment);
  }
  const normalized = prefix + segments.join("/");
  return /^[A-Za-z]:$/.test(normalized) ? `${normalized}/` : normalized;
}

/** Identity only. Never changes the saved path or the authority used for a file read. */
export function normalizeArtifactKey(key: string): string {
  let parts: unknown;
  try {
    parts = JSON.parse(key);
  } catch {
    return key;
  }
  if (!Array.isArray(parts) || !parts.every((part) => typeof part === "string")) return key;
  if (parts.length === 3 && parts[1] === "upload")
    return JSON.stringify([parts[0], "upload", normalizedPath(parts[2])]);
  if (parts.length !== 4 || parts[1] !== "workspace") return key;
  let root = normalizedPath(parts[2]);
  let path = normalizedPath(parts[3]);
  if (/^(?:[A-Za-z]:\/|\/\/)/.test(root)) {
    root = root.toLowerCase();
    path = path.toLowerCase();
  }
  const prefix = root.endsWith("/") ? root : `${root}/`;
  if (path.startsWith(prefix)) path = path.slice(prefix.length);
  return JSON.stringify([parts[0], "workspace", root, path]);
}
