import { access, readdir } from "node:fs/promises";
import { delimiter, extname, isAbsolute, join } from "node:path";
import { app, shell } from "electron";
import type { ConfiguredStreamApp } from "./source-registry.js";
import { extractWindowsExecutableIcon } from "./windows-app-icon.js";

function configuredAppIconPaths(source: ConfiguredStreamApp, target: string): string[] {
  const paths: string[] = [];
  if (isAbsolute(target)) paths.push(target);
  else if (source.kind === "command" && /^[\w.-]+$/.test(target)) {
    const names = extname(target) ? [target] : [target, `${target}.exe`];
    for (const directory of (process.env.PATH ?? "").split(delimiter)) {
      if (directory) for (const name of names) paths.push(join(directory, name));
    }
  }
  return paths;
}

/** Resolve an installed application's icon on the host. Never send its path to clients. */
export async function resolveConfiguredAppIcon(
  source: ConfiguredStreamApp,
): Promise<string | null> {
  const target = source.targetRef.trim();
  for (const path of configuredAppIconPaths(source, target)) {
    try {
      await access(path);
      if (process.platform === "win32" && extname(path).toLowerCase() === ".exe") {
        const embedded = await extractWindowsExecutableIcon(path);
        if (embedded) return embedded;
      }
      const image = await app.getFileIcon(path, { size: "large" });
      if (image.isEmpty()) continue;
      const png = image.resize({ width: 48, height: 48 }).toPNG();
      if (png.length > 0 && png.length <= 24_000)
        return `data:image/png;base64,${png.toString("base64")}`;
    } catch {
      // A saved command may be absent on this machine or have no readable icon.
    }
  }
  // Windows GUI commands commonly have a Start Menu shortcut but no PATH entry.
  // Resolve only icon metadata; this never launches a shortcut or changes capture matching.
  if (process.platform === "win32" && source.kind === "command" && /^[\w.-]+$/.test(target)) {
    const shortcut = await findWindowsAppShortcut(target);
    if (shortcut) {
      try {
        const details = shell.readShortcutLink(shortcut);
        const iconPath = details.icon && isAbsolute(details.icon) ? details.icon : details.target;
        if (iconPath && isAbsolute(iconPath))
          return resolveConfiguredAppIcon({ ...source, kind: "file", targetRef: iconPath });
      } catch {
        // Unreadable shortcuts retain the client's normal fallback icon.
      }
    }
  }
  return null;
}

export async function findWindowsAppShortcut(command: string): Promise<string | null> {
  const normalize = (name: string) =>
    name
      .replace(/\.(exe|lnk)$/i, "")
      .replace(/[\s._-]/g, "")
      .toLowerCase();
  const expected = normalize(command);
  const roots = [process.env.APPDATA, process.env.ProgramData].filter((root): root is string =>
    Boolean(root),
  );
  const pending = roots.map((root) => ({
    path: join(root, "Microsoft", "Windows", "Start Menu", "Programs"),
    depth: 0,
  }));
  let inspected = 0;
  let match: string | null = null;
  while (pending.length > 0 && inspected < 2_048) {
    const current = pending.shift()!;
    const entries = await readdir(current.path, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (++inspected > 2_048) return null;
      if (entry.isSymbolicLink()) continue;
      const path = join(current.path, entry.name);
      if (entry.isDirectory() && current.depth < 4)
        pending.push({ path, depth: current.depth + 1 });
      if (
        !entry.isFile() ||
        !entry.name.toLowerCase().endsWith(".lnk") ||
        normalize(entry.name) !== expected
      )
        continue;
      // Ambiguous command aliases must not pick a logo from an arbitrary installation.
      if (match) return null;
      match = path;
    }
  }
  return pending.length === 0 ? match : null;
}
