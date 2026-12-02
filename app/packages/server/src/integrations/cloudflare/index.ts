/**
 * Cloudflare through its Wrangler CLI. Command and token facts were checked against
 * developers.cloudflare.com on 2026-11-25. Wrangler has no link command: the destination is
 * the `name` in the project's Wrangler configuration.
 */
export const cloudflareWebCommands = {
  auth: ["whoami", "--json"],
  login: ["login"],
};

export const CLOUDFLARE_CONFIG_FILES = ["wrangler.json", "wrangler.jsonc", "wrangler.toml"];

interface CloudflareProject {
  read(path: string): string | null;
  exists(path: string): boolean;
  isPublishableFolder(path: string): boolean;
}

type CloudflareTarget =
  | { ok: true; args: string[]; destination: string; summary: string }
  | { ok: false; reason: string };

interface WranglerFacts {
  name?: string;
  /** The Worker's entry module. */
  main?: string;
  pagesDirectory?: string;
  /** Null when assets are declared but their folder could not be read. */
  assetsDirectory?: string | null;
}

/** Remove comments and trailing commas without touching string contents. */
function parseJsonc(source: string): unknown {
  const withoutComments = source.replace(
    /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (_match, text: string | undefined) => text ?? "",
  );
  return JSON.parse(
    withoutComments.replace(
      /("(?:\\.|[^"\\])*")|,(\s*[}\]])/g,
      (_match, text: string | undefined, close: string | undefined) => text ?? close ?? "",
    ),
  );
}

function jsonFacts(source: string): WranglerFacts | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = parseJsonc(source) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const text = (value: unknown) => (typeof value === "string" ? value : undefined);
  const assets = parsed.assets as { directory?: unknown } | undefined;
  return {
    name: text(parsed.name),
    main: text(parsed.main),
    pagesDirectory: text(parsed.pages_build_output_dir),
    ...(assets === undefined ? {} : { assetsDirectory: text(assets?.directory) ?? null }),
  };
}

/** Reads only the few keys the destination check needs; anything unclear stays unread. */
function tomlFacts(source: string): WranglerFacts {
  const values = new Map<string, string>();
  let section = "";
  let declaresAssets = false;
  for (const line of source.split(/\r?\n/)) {
    const header = /^\s*\[\[?\s*([^\]]+?)\s*\]?\]\s*(#.*)?$/.exec(line);
    if (header) {
      section = header[1]!;
      if (section === "assets") declaresAssets = true;
      continue;
    }
    const pair = /^\s*([A-Za-z0-9_.-]+)\s*=\s*(.*)$/.exec(line);
    if (!pair) continue;
    const key = section ? `${section}.${pair[1]}` : pair[1]!;
    const value = pair[2]!;
    if (key === "assets" || key.startsWith("assets.")) declaresAssets = true;
    const quoted = /^(?:"([^"\\]*)"|'([^']*)')\s*(#.*)?$/.exec(value);
    if (quoted) values.set(key, quoted[1] ?? quoted[2] ?? "");
    const inline = key === "assets" && /\bdirectory\s*=\s*(?:"([^"\\]*)"|'([^']*)')/.exec(value);
    if (inline) values.set("assets.directory", inline[1] ?? inline[2] ?? "");
  }
  return {
    name: values.get("name"),
    main: values.get("main"),
    pagesDirectory: values.get("pages_build_output_dir"),
    ...(declaresAssets ? { assetsDirectory: values.get("assets.directory") ?? null } : {}),
  };
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,62}$/;

const refuse = (reason: string): CloudflareTarget => ({ ok: false, reason });

export function cloudflareDeployTarget(project: CloudflareProject): CloudflareTarget {
  const file = CLOUDFLARE_CONFIG_FILES.find((path) => project.exists(path));
  if (!file)
    return refuse(
      "Add a Wrangler configuration file (wrangler.jsonc, wrangler.json or wrangler.toml) that names this project.",
    );
  const source = project.read(file);
  let facts: WranglerFacts | null = null;
  if (source !== null) facts = file.endsWith(".toml") ? tomlFacts(source) : jsonFacts(source);
  if (!facts) return refuse(`Amble could not read ${file}. Check the file, then check again.`);
  const { name, main, pagesDirectory, assetsDirectory } = facts;
  if (!name || !NAME.test(name)) return refuse(`Set "name" in ${file}, then check again.`);
  if (pagesDirectory !== undefined) {
    if (!project.isPublishableFolder(pagesDirectory))
      return refuse(
        `Build the project first. pages_build_output_dir in ${file} must be a folder inside the project, not the project folder itself.`,
      );
    const folder = pagesDirectory.replace(/^(\.\/)+/, "");
    return {
      ok: true,
      args: ["pages", "deploy", `./${folder}`, `--project-name=${name}`],
      destination: name,
      summary: `Runs wrangler pages deploy on this computer, uploading ${folder} as it is now to the Pages project ${name}. Amble does not build it first. The deployment is publicly reachable.`,
    };
  }
  if (assetsDirectory !== undefined) {
    if (assetsDirectory === null || !project.isPublishableFolder(assetsDirectory))
      return refuse(
        `Build the project first. assets.directory in ${file} must be a folder inside the project, not the project folder itself.`,
      );
  } else if (!main) {
    // A name alone gives Wrangler nothing to deploy.
    return refuse(
      `Set "main", assets.directory or pages_build_output_dir in ${file}, then check again.`,
    );
  }
  return {
    ok: true,
    args: ["deploy"],
    destination: name,
    summary: `Runs wrangler deploy on this computer for the Worker ${name}, including any build command in ${file}. The deployment can be publicly reachable.`,
  };
}
