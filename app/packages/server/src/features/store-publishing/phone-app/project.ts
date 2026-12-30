import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { hostedProject } from "../store-submission/hosted-project.js";
import {
  LEGACY_STORE_LOCAL_DIRECTORY,
  STORE_LOCAL_DIRECTORY,
} from "../store-submission/store-paths.js";
import {
  MARKER,
  PUSH_WORKER,
  iconSvg,
  manifestObject,
  phoneClientScript,
  staticWorker,
  viteEntry,
} from "./assets.js";

export const VITE_PWA_PACKAGE = "vite-plugin-pwa@^2.0.0";
const VITE_CONFIGS = ["vite.config.ts", "vite.config.js", "vite.config.mts", "vite.config.mjs"];
const ICON_SIZES = [
  ["amble-icon-180.png", 180],
  ["amble-icon-192.png", 192],
  ["amble-icon-512.png", 512],
] as const;

export type PhoneProjectKind = "vite" | "static" | "unsupported";

export interface PhonePlan {
  kind: PhoneProjectKind;
  appName: string;
  /** True when nothing is left to write or install. */
  ready: boolean;
  /** Why Amble cannot set this project up, in words for the person. */
  problem?: string;
  writes: { path: string; content: string }[];
  icons: string[];
  install?: string;
  /** Changes with anything the person reviewed. */
  planId: string;
}

const UNSUPPORTED =
  "Amble sets this up automatically for Vite apps and plain HTML apps, and this project is neither. You can still publish it and open the link on your phone, but it will not work offline or send notifications. You can ask Amble in chat to add those for your framework.";

async function read(cwd: string, path: string): Promise<string | null> {
  try {
    return await readFile(join(cwd, path), "utf8");
  } catch {
    return null;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** The project checks are synchronous, so what they ask about is looked up first. */
async function environment(cwd: string) {
  const found = new Set<string>();
  for (const folder of [STORE_LOCAL_DIRECTORY, LEGACY_STORE_LOCAL_DIRECTORY]) {
    const saved = join(cwd, folder, "store");
    if (await exists(saved)) found.add(saved);
  }
  const resolved = new Map<string, string>();
  for (const path of [cwd, join(cwd, "public")]) {
    const real = await realpath(path).catch(() => null);
    if (real) resolved.set(path, real);
  }
  return hostedProject(
    {
      readTextFile: () => null,
      exists: (path) => found.has(path),
      join,
      realPath: (path) => resolved.get(path) ?? null,
    },
    cwd,
  );
}

async function packageJson(cwd: string): Promise<Record<string, unknown> | null> {
  try {
    return JSON.parse((await read(cwd, "package.json")) ?? "null");
  } catch {
    return null;
  }
}

function appName(cwd: string, html: string | null, pkg: Record<string, unknown> | null): string {
  const title = /<title>([^<]{1,80})<\/title>/i.exec(html ?? "")?.[1]?.trim();
  const named = typeof pkg?.name === "string" ? pkg.name : basename(cwd);
  return (title || named).replace(/[<>&"'`\\]/g, "").slice(0, 45) || "My app";
}

/** Adds the manifest link and page script once, before </head>. */
function htmlWithPhoneTags(html: string, manifestLink: boolean): string | null {
  if (html.includes(MARKER)) return html;
  const head = /<\/head>/i.exec(html);
  if (!head) return null;
  const tags = [
    `<!-- ${MARKER} -->`,
    ...(manifestLink ? ['<link rel="manifest" href="./amble.webmanifest" />'] : []),
    '<link rel="apple-touch-icon" href="./amble-icon-180.png" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="theme-color" content="#111111" />',
    '<script src="./amble-phone.js" defer></script>',
  ];
  return `${html.slice(0, head.index)}  ${tags.join("\n    ")}\n  ${html.slice(head.index)}`;
}

function viteConfigWithPlugin(source: string, name: string): string | null {
  if (source.includes(MARKER)) return source;
  const entry = viteEntry(name);
  const importLine = `import { VitePWA } from "vite-plugin-pwa"; // ${MARKER}\n`;
  const plugins = /\bplugins\s*:\s*\[/.exec(source);
  const object = /(defineConfig\(\s*\{|export default\s*\{)/.exec(source);
  const at = plugins ?? object;
  if (!at) return null;
  const end = at.index + at[0].length;
  const addition = plugins ? `\n    ${entry}` : `\n  plugins: [${entry}],`;
  return `${importLine}${source.slice(0, end)}${addition}${source.slice(end)}`;
}

/** Top-level files and `assets/`, for the plain HTML offline copy. */
async function staticFiles(cwd: string): Promise<string[]> {
  const shown = /\.(html|js|mjs|css|json|png|jpe?g|svg|webp|gif|ico|woff2?)$/i;
  const list = async (folder: string) => {
    try {
      return (await readdir(join(cwd, folder), { withFileTypes: true }))
        .filter((entry) => entry.isFile() && !/^(\.|amble[-.])/.test(entry.name))
        .filter((entry) => shown.test(entry.name))
        .map((entry) => (folder ? `${folder}/${entry.name}` : entry.name));
    } catch {
      return [];
    }
  };
  const skipped = new Set(["sw.js", "package.json", "package-lock.json"]);
  // Amble's own files are named here, so writing them does not change the list.
  const added = ["amble.webmanifest", "amble-phone.js", "amble-icon-192.png"];
  const own = [...(await list("")), ...(await list("assets"))]
    .filter((file) => !skipped.has(file))
    .sort();
  return [...own.slice(0, 100), ...added];
}

interface Draft {
  kind: PhoneProjectKind;
  appName: string;
  problem?: string;
  writes?: { path: string; content: string }[];
  icons?: string[];
  install?: string;
}

/** Keeps only the changes still needed and names the reviewed set. */
async function finish(cwd: string, draft: Draft): Promise<PhonePlan> {
  const writes: Draft["writes"] & {} = [];
  for (const file of draft.writes ?? [])
    if ((await read(cwd, file.path)) !== file.content) writes.push(file);
  const icons: string[] = [];
  for (const path of draft.icons ?? []) if (!(await exists(join(cwd, path)))) icons.push(path);
  const install = draft.install;
  const planId = createHash("sha256")
    .update(JSON.stringify([draft.kind, writes, icons, install]))
    .digest("hex")
    .slice(0, 32);
  return {
    kind: draft.kind,
    appName: draft.appName,
    ...(draft.problem ? { problem: draft.problem } : {}),
    ready: !draft.problem && writes.length === 0 && icons.length === 0 && !install,
    writes,
    icons,
    ...(install ? { install } : {}),
    planId,
  };
}

/** A file with Amble's name that Amble did not write is left alone. */
async function foreignFile(cwd: string, paths: string[]): Promise<string | null> {
  for (const path of paths) if ((await read(cwd, path))?.includes(MARKER) === false) return path;
  return null;
}

async function vitePlan(
  cwd: string,
  publicKey: string,
  pkg: Record<string, unknown>,
): Promise<PhonePlan> {
  const html = (await read(cwd, "index.html"))!;
  const name = appName(cwd, html, pkg);
  const refuse = (problem: string) => finish(cwd, { kind: "vite", appName: name, problem });
  const dependencies = {
    ...(pkg.dependencies as object),
    ...(pkg.devDependencies as object),
  } as Record<string, unknown>;
  const present = async (paths: readonly string[]) => {
    for (const path of paths) if (await exists(join(cwd, path))) return path;
    return undefined;
  };
  const config = (await present(VITE_CONFIGS)) ?? "vite.config.js";
  const source =
    (await read(cwd, config)) ??
    'import { defineConfig } from "vite";\n\nexport default defineConfig({\n});\n';
  if (!source.includes(MARKER) && /VitePWA|vite-plugin-pwa/.test(source))
    return refuse(
      "This project already has its own offline app setup, so Amble will not change it. Publish it as it is, or ask Amble in chat to add notifications to it.",
    );
  if (/\b(publicDir|root)\s*:/.test(source))
    return refuse(
      `${config} moves the app's folders, so Amble cannot place the files safely. Ask Amble in chat to add them.`,
    );
  const otherLock = await present(["pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"]);
  const installNeeded = !dependencies["vite-plugin-pwa"];
  if (installNeeded && otherLock)
    return refuse(
      `This project uses ${otherLock}. Add ${VITE_PWA_PACKAGE} as a development dependency with that tool (or ask Amble in chat), then check again.`,
    );
  if (
    (await exists(join(cwd, "public"))) &&
    !(await environment(cwd)).isPublishableFolder("public")
  )
    return refuse("The public folder points outside this project.");
  const nextConfig = viteConfigWithPlugin(source, name);
  const nextHtml = htmlWithPhoneTags(html, false);
  if (!nextConfig || !nextHtml)
    return refuse(
      `Amble could not find where to add this in ${nextConfig ? "index.html" : config}. Ask Amble in chat to add it.`,
    );
  const scripts = ["public/amble-phone.js", "public/amble-push-sw.js"];
  const foreign = await foreignFile(cwd, scripts);
  if (foreign) return refuse(`${foreign} already exists and was not written by Amble.`);
  return finish(cwd, {
    kind: "vite",
    appName: name,
    writes: [
      { path: scripts[0]!, content: phoneClientScript(publicKey, null) },
      { path: scripts[1]!, content: PUSH_WORKER },
      { path: config, content: nextConfig },
      { path: "index.html", content: nextHtml },
    ],
    icons: ICON_SIZES.map(([file]) => `public/${file}`),
    ...(installNeeded ? { install: VITE_PWA_PACKAGE } : {}),
  });
}

async function staticPlan(cwd: string, publicKey: string): Promise<PhonePlan> {
  const html = (await read(cwd, "index.html"))!;
  const name = appName(cwd, html, null);
  const refuse = (problem: string) => finish(cwd, { kind: "static", appName: name, problem });
  if ((await environment(cwd)).holdsSavedKeys())
    return refuse(
      "This app is the whole project folder, and that folder holds saved publishing keys that a web host could make public. Remove the saved keys, sign in to the host instead, then check again.",
    );
  if (
    !html.includes(MARKER) &&
    (/rel=["']manifest["']/i.test(html) || (await exists(join(cwd, "sw.js"))))
  )
    return refuse(
      "This app already has its own offline app setup, so Amble will not change it. Publish it as it is.",
    );
  const nextHtml = htmlWithPhoneTags(html, true);
  if (!nextHtml) return refuse("Amble could not find </head> in index.html.");
  const foreign = await foreignFile(cwd, ["sw.js", "amble-phone.js", "amble-push-sw.js"]);
  if (foreign) return refuse(`${foreign} already exists and was not written by Amble.`);
  const ignored = (await read(cwd, ".vercelignore")) ?? "";
  return finish(cwd, {
    kind: "static",
    appName: name,
    writes: [
      { path: "amble-phone.js", content: phoneClientScript(publicKey, "sw.js") },
      { path: "amble-push-sw.js", content: PUSH_WORKER },
      { path: "sw.js", content: staticWorker(await staticFiles(cwd)) },
      { path: "amble.webmanifest", content: `${JSON.stringify(manifestObject(name), null, 2)}\n` },
      { path: "index.html", content: nextHtml },
      // Keeps Amble's local folder out of a Vercel upload of the project folder.
      ...(/^\.amble\/?\r?$/m.test(ignored)
        ? []
        : [
            {
              path: ".vercelignore",
              content: `${ignored}${ignored && !ignored.endsWith("\n") ? "\n" : ""}.amble\n`,
            },
          ]),
    ],
    icons: ICON_SIZES.map(([file]) => file),
  });
}

export async function planPhoneApp(cwd: string, publicKey: string): Promise<PhonePlan> {
  const pkg = await packageJson(cwd);
  const hasPage = await exists(join(cwd, "index.html"));
  const dependencies = { ...(pkg?.dependencies as object), ...(pkg?.devDependencies as object) };
  if (hasPage && pkg && "vite" in dependencies) return vitePlan(cwd, publicKey, pkg);
  const builds = Boolean((pkg?.scripts as Record<string, unknown> | undefined)?.build);
  if (hasPage && !builds) return staticPlan(cwd, publicKey);
  return finish(cwd, {
    kind: "unsupported",
    appName: appName(cwd, null, pkg),
    problem: UNSUPPORTED,
  });
}

export async function renderIcon(name: string, size: number): Promise<Buffer> {
  const { default: sharp } = await import("sharp");
  return sharp(Buffer.from(iconSvg(name)))
    .resize(size, size)
    .png()
    .toBuffer();
}

/** Writes exactly the reviewed plan. Nothing is written when the install fails. */
export async function applyPhonePlan(
  cwd: string,
  plan: PhonePlan,
  deps: {
    install(packageName: string): Promise<boolean>;
    assertAllowed(): void;
    icon?: typeof renderIcon;
  },
): Promise<void> {
  if (plan.problem) throw new Error(plan.problem);
  deps.assertAllowed();
  if (plan.install && !(await deps.install(plan.install)))
    throw new Error(
      "npm could not add vite-plugin-pwa to this project. Check that Node.js is installed and this computer is online. No app files were changed.",
    );
  const icons = await Promise.all(
    plan.icons.map(async (path) => {
      const size = Number(/(\d+)\.png$/.exec(path)![1]);
      return { path, content: await (deps.icon ?? renderIcon)(plan.appName, size) };
    }),
  );
  deps.assertAllowed();
  for (const file of [...icons, ...plan.writes]) {
    await mkdir(dirname(join(cwd, file.path)), { recursive: true });
    await writeFile(join(cwd, file.path), file.content);
  }
}
