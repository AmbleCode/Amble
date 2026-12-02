import { STORE_SUBMISSION_CODES, StoreSubmissionError } from "./errors.js";
import { probeToolchainOnce } from "./toolchain-probe.js";
import { findStoreFile, STORE_LOCAL_DIRECTORY } from "./store-paths.js";
import { vercelWebCommands } from "../../../integrations/vercel/index.js";
import { netlifyWebCommands } from "../../../integrations/netlify/index.js";
import { railwayWebCommands } from "../../../integrations/railway/index.js";
import {
  cloudflareDeployTarget,
  cloudflareWebCommands,
} from "../../../integrations/cloudflare/index.js";
import { flyDeployTarget, flyWebCommands } from "../../../integrations/fly/index.js";
import { surgeDeployTarget, surgeWebCommands } from "../../../integrations/surge/index.js";
import { hostedProject } from "./hosted-project.js";

/** Providers without `link` take their destination from a file in the project. */
export const WEB_ACCOUNT_COMMANDS: Record<
  Exclude<WebProvider, "replit">,
  { auth: string[]; login: string[]; link?: string[] }
> = {
  vercel: vercelWebCommands,
  netlify: netlifyWebCommands,
  railway: railwayWebCommands,
  cloudflare: cloudflareWebCommands,
  fly: flyWebCommands,
  surge: surgeWebCommands,
};

export type WebCliAuth = "authenticated" | "required" | "unknown";
export const WEB_CLI_PROBE_TIMEOUT_MS = 10_000;
/** Native CLI accounts must not be overridden by ambient automation tokens. */
export const WEB_NATIVE_ACCOUNT_ENV = {
  VERCEL_TOKEN: undefined,
  NETLIFY_AUTH_TOKEN: undefined,
  RAILWAY_TOKEN: undefined,
  RAILWAY_API_TOKEN: undefined,
  CLOUDFLARE_API_TOKEN: undefined,
  CLOUDFLARE_API_KEY: undefined,
  CLOUDFLARE_EMAIL: undefined,
  FLY_API_TOKEN: undefined,
  FLY_ACCESS_TOKEN: undefined,
  SURGE_TOKEN: undefined,
  CI: "true",
  NO_COLOR: "1",
};

export type WebProvider =
  | "vercel"
  | "netlify"
  | "railway"
  | "replit"
  | "cloudflare"
  | "fly"
  | "surge";

/** Clients that name no catalog parse only these. */
const ORIGINAL_PROVIDERS: ReadonlySet<WebProvider> = new Set([
  "vercel",
  "netlify",
  "railway",
  "replit",
]);

export interface WebReleaseCommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  errorCode?: string;
}

export interface WebReleaseEnvironment {
  run(
    command: string,
    args: string[],
    cwd?: string,
    envOverlay?: Record<string, string | undefined>,
    timeoutMs?: number,
  ): Promise<WebReleaseCommandResult>;
  readTextFile(path: string): string | null;
  exists(path: string): boolean;
  join(...parts: string[]): string;
  env?: Record<string, string | undefined>;
  /** Neutral host-owned directory for CLI account probes and tool installation. */
  homeDir?: string;
  ensureDir?(path: string): void;
  writeTextFile?(path: string, content: string): void;
  writeStoreCredential?(cwd: string, fileName: string, content: string): void;
  /** Resolves symlinks and junctions; null when the path does not exist. */
  realPath?(path: string): string | null;
  platform?: NodeJS.Platform;
}

export interface WebProviderStatus {
  id: WebProvider;
  label: string;
  configured: boolean;
  configPaths: string[];
  cliInstalled: boolean;
  cliCommand: string;
  linked: boolean;
  tokenSaved: boolean;
  installRecipeId: string | null;
  canDeploy: boolean;
  nextStep: string | null;
  detail: string;
  /** Additive, opt-in facts. Older peers retain the token-only contract. */
  cliAuth?: WebCliAuth;
  connectionSupported?: boolean;
  destination?: string;
  /** False when the destination comes from a project file instead of a link step. */
  linkSupported?: boolean;
}

interface WebProviderDefinition {
  id: WebProvider;
  label: string;
  cliCommand: string;
  npmPackage: string;
  configPaths: string[];
  /** Files the provider's CLI writes when the project is linked to a site/service. */
  linkPaths: string[];
  tokenFileName: string;
  tokenVariable: string;
  deployArgs: string[] | null;
  /** What the deploy does, shown before the user confirms. */
  deploySummary: string;
  /** Steps that always run in the provider's own workspace, not the host. */
  guided: boolean;
  /** Fixed arguments chosen from validated project files, for providers without `deployArgs`. */
  deployTarget?: (project: ReturnType<typeof hostedProject>) => ReturnType<typeof flyDeployTarget>;
  versionArgs?: string[];
  /** Variables that would take precedence over the saved token. */
  clearedWithToken?: string[];
}

const DEFINITIONS: WebProviderDefinition[] = [
  {
    id: "vercel",
    label: "Vercel",
    cliCommand: "vercel",
    npmPackage: "vercel",
    configPaths: ["vercel.json", ".vercel/project.json"],
    linkPaths: [".vercel/project.json"],
    tokenFileName: "web-vercel-token",
    tokenVariable: "VERCEL_TOKEN",
    deployArgs: ["deploy", "--prod", "--yes"],
    deploySummary:
      "Runs vercel deploy --prod on this computer. Vercel builds the project remotely and the deployment is publicly reachable.",
    guided: false,
  },
  {
    id: "netlify",
    label: "Netlify",
    cliCommand: "netlify",
    npmPackage: "netlify-cli",
    configPaths: ["netlify.toml", ".netlify/state.json"],
    linkPaths: [".netlify/state.json"],
    tokenFileName: "web-netlify-token",
    tokenVariable: "NETLIFY_AUTH_TOKEN",
    deployArgs: ["deploy", "--prod"],
    deploySummary:
      "Runs netlify deploy --prod on this computer. Netlify builds and publishes the linked site, which is publicly reachable.",
    guided: false,
  },
  {
    id: "railway",
    label: "Railway",
    cliCommand: "railway",
    npmPackage: "@railway/cli",
    configPaths: ["railway.json", "railway.toml"],
    linkPaths: [".railway/config.json"],
    tokenFileName: "web-railway-token",
    tokenVariable: "RAILWAY_TOKEN",
    deployArgs: ["up", "--detach"],
    deploySummary:
      "Runs railway up on this computer. Railway builds and deploys the linked service, which is publicly reachable.",
    guided: false,
  },
  {
    id: "replit",
    label: "Replit",
    cliCommand: "replit",
    npmPackage: "replit",
    configPaths: [".replit", "replit.nix", ".replitignore"],
    linkPaths: [],
    tokenFileName: "web-replit-token",
    tokenVariable: "REPLIT_TOKEN",
    deployArgs: null,
    deploySummary: "Deployments run from the Replit workspace, not from this computer.",
    guided: true,
  },
  {
    id: "cloudflare",
    label: "Cloudflare",
    cliCommand: "wrangler",
    npmPackage: "wrangler",
    configPaths: ["wrangler.jsonc", "wrangler.json", "wrangler.toml"],
    linkPaths: [],
    tokenFileName: "web-cloudflare-token",
    tokenVariable: "CLOUDFLARE_API_TOKEN",
    clearedWithToken: ["CLOUDFLARE_API_KEY", "CLOUDFLARE_EMAIL"],
    deployArgs: null,
    deployTarget: cloudflareDeployTarget,
    deploySummary:
      "Runs wrangler on this computer. Cloudflare publishes the project named in its Wrangler configuration.",
    guided: false,
  },
  {
    id: "fly",
    label: "Fly.io",
    cliCommand: "flyctl",
    npmPackage: "",
    versionArgs: ["version"],
    configPaths: ["fly.toml"],
    linkPaths: [],
    tokenFileName: "web-fly-token",
    tokenVariable: "FLY_API_TOKEN",
    clearedWithToken: ["FLY_ACCESS_TOKEN"],
    deployArgs: null,
    deployTarget: flyDeployTarget,
    deploySummary: "Runs flyctl deploy on this computer. Fly.io builds and deploys the app.",
    guided: false,
  },
  {
    id: "surge",
    label: "Surge",
    cliCommand: "surge",
    npmPackage: "surge",
    configPaths: ["dist/CNAME", "build/CNAME", "out/CNAME", "_site/CNAME", "public/CNAME"],
    linkPaths: [],
    tokenFileName: "web-surge-token",
    tokenVariable: "SURGE_TOKEN",
    deployArgs: null,
    deployTarget: surgeDeployTarget,
    deploySummary: "Runs surge on this computer. Surge publishes a built folder.",
    guided: false,
  },
];

export function getWebProviderDefinition(id: WebProvider): WebProviderDefinition {
  const definition = DEFINITIONS.find((item) => item.id === id);
  if (!definition) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.unknownWebProvider,
      `Unknown web provider: ${id}`,
    );
  }
  return definition;
}

interface WebInstallRecipe {
  recipeId: string;
  command: "npm" | "brew";
  args: string[];
}

const npmRecipe = (id: string, name: string): WebInstallRecipe => ({
  recipeId: `web-${id}-npm`,
  command: "npm",
  args: ["install", "--global", name],
});

export const WEB_INSTALL_RECIPES: Record<WebProvider, WebInstallRecipe | null> = {
  vercel: npmRecipe("vercel", "vercel"),
  netlify: npmRecipe("netlify", "netlify-cli"),
  railway: npmRecipe("railway", "@railway/cli"),
  replit: null,
  // Cloudflare recommends a per-project install; Amble installs for this computer so that
  // the tool is never resolved from inside a project.
  cloudflare: npmRecipe("cloudflare", "wrangler"),
  // flyctl is not an npm package. Fly documents Homebrew for macOS; its other installers pipe a
  // downloaded script into a shell, which Amble does not run.
  fly: { recipeId: "web-fly-brew", command: "brew", args: ["install", "flyctl"] },
  surge: npmRecipe("surge", "surge"),
};

/** The recipe this computer can run, if any. */
async function availableRecipe(
  env: WebReleaseEnvironment,
  provider: WebProvider,
): Promise<WebInstallRecipe | null> {
  const recipe = WEB_INSTALL_RECIPES[provider];
  if (recipe?.command !== "brew") return recipe;
  if (env.platform !== "darwin") return null;
  const brew = await env.run(
    "brew",
    ["--version"],
    env.homeDir,
    undefined,
    WEB_CLI_PROBE_TIMEOUT_MS,
  );
  return brew.ok ? recipe : null;
}

function tokenPath(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
): string {
  return (
    findStoreFile(env, cwd, definition.tokenFileName) ??
    env.join(cwd, STORE_LOCAL_DIRECTORY, "store", definition.tokenFileName)
  );
}

export function readWebToken(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
): string | null {
  const raw = env.readTextFile(tokenPath(env, cwd, definition));
  const token = raw?.trim() ?? "";
  return token.length > 0 ? token : null;
}

interface WebFacts {
  cliInstalled: boolean;
  tokenSaved: boolean;
  linked: boolean;
  /** Why the project's files do not yet name a destination. */
  targetProblem?: string;
}

function nextStepFor(definition: WebProviderDefinition, facts: WebFacts): string | null {
  if (definition.guided) {
    return "Connect this repository to Replit and use Deploy in the Replit workspace.";
  }
  if (!facts.cliInstalled) return `Install the ${definition.label} CLI on this computer.`;
  if (!facts.tokenSaved) {
    return `Save a ${definition.label} token so the CLI can deploy without an interactive login.`;
  }
  if (facts.targetProblem) return facts.targetProblem;
  if (!facts.linked) {
    return `Link this project to ${definition.label} once (run the provider's link command in a terminal on this computer), then check again.`;
  }
  return null;
}

async function cliInstalled(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
): Promise<boolean> {
  // Whether a provider's CLI is installed does not change between two looks at the page, and each
  // check starts a Node program: ask once, and share the answer between the inspections one page
  // opening starts together.
  const result = await probeToolchainOnce(env, `web-cli\u0000${definition.cliCommand}`, () =>
    env.run(
      definition.cliCommand,
      definition.versionArgs ?? ["--version"],
      env.homeDir ?? cwd,
      undefined,
      WEB_CLI_PROBE_TIMEOUT_MS,
    ),
  );
  return result.ok;
}

async function inspectProvider(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
  cliConnection: boolean,
): Promise<WebProviderStatus> {
  const configPaths = definition.configPaths.filter((path) => env.exists(env.join(cwd, path)));
  const tokenSaved = readWebToken(env, cwd, definition) !== null;
  const installed = definition.guided ? false : await cliInstalled(env, cwd, definition);
  const connectionSupported = cliConnection && !definition.guided && Boolean(env.homeDir);
  const cliAuth =
    connectionSupported && installed ? await inspectWebCliAuth(env, definition.id) : "unknown";
  const target = definition.deployTarget?.(hostedProject(env, cwd));
  const { linked, destination } = target
    ? hostedLink(target)
    : await inspectWebLink(
        env,
        cwd,
        definition,
        connectionSupported && installed,
        cliAuth,
        tokenSaved,
      );
  const facts: WebFacts = {
    cliInstalled: installed,
    tokenSaved: tokenSaved || cliAuth === "authenticated",
    linked,
    ...(target && !target.ok ? { targetProblem: target.reason } : {}),
  };
  const canDeploy = !definition.guided && installed && facts.tokenSaved && linked;
  const configured = configPaths.length > 0;
  const connection = connectionSupported ? { cliAuth, connectionSupported: true, destination } : {};
  const installRecipeId = await advertisedRecipeId(env, definition, installed);
  const nextStep =
    manualInstallStep(definition, installed, installRecipeId) ??
    webConnectionNextStep(definition, facts, connectionSupported, cliAuth);
  return {
    id: definition.id,
    label: definition.label,
    configured,
    configPaths,
    cliInstalled: installed,
    cliCommand: definition.cliCommand,
    linked,
    tokenSaved,
    installRecipeId,
    canDeploy,
    nextStep,
    detail: target?.ok ? target.summary : webProviderDetail(definition, configPaths),
    ...connection,
    ...(definition.deployTarget ? { linkSupported: false, destination } : {}),
  };
}

/** An installed CLI keeps naming its recipe; a missing one only if this computer can run it. */
async function advertisedRecipeId(
  env: WebReleaseEnvironment,
  definition: WebProviderDefinition,
  installed: boolean,
): Promise<string | null> {
  const recipe = WEB_INSTALL_RECIPES[definition.id];
  if (!recipe) return null;
  if (recipe.command !== "brew") return recipe.recipeId;
  if (installed) return env.platform === "darwin" ? recipe.recipeId : null;
  return (await availableRecipe(env, definition.id))?.recipeId ?? null;
}

/** flyctl has no recipe where Homebrew is not available. */
function manualInstallStep(
  definition: WebProviderDefinition,
  installed: boolean,
  installRecipeId: string | null,
): string | null {
  if (definition.id !== "fly" || installed || installRecipeId) return null;
  return "Install flyctl using Fly.io's instructions for this computer, then check again.";
}

function hostedLink(target: ReturnType<typeof flyDeployTarget>) {
  const shown = target.ok && target.destination.length <= 150 ? target.destination : undefined;
  return { linked: target.ok, destination: shown };
}

function readWebDestination(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
): string | undefined {
  if (definition.id === "vercel" || definition.id === "netlify") {
    const path = definition.id === "vercel" ? ".vercel/project.json" : ".netlify/state.json";
    try {
      const metadata = JSON.parse(env.readTextFile(env.join(cwd, path)) ?? "{}");
      const id = definition.id === "vercel" ? metadata.projectId : metadata.siteId;
      if (typeof id === "string" && /^[\w.-]{1,150}$/.test(id)) return id;
    } catch {
      /* An invalid link stays with the provider's own validation. */
    }
  }
  return undefined;
}

async function inspectWebLink(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
  connectionSupported: boolean,
  cliAuth: WebCliAuth,
  tokenSaved: boolean,
) {
  let linked = definition.linkPaths.some((path) => env.exists(env.join(cwd, path)));
  let destination = readWebDestination(env, cwd, definition);
  if (
    connectionSupported &&
    definition.id === "railway" &&
    (cliAuth === "authenticated" || tokenSaved)
  ) {
    const token = cliAuth === "authenticated" ? null : readWebToken(env, cwd, definition);
    const result = await env.run(
      "railway",
      railwayWebCommands.status,
      cwd,
      { ...WEB_NATIVE_ACCOUNT_ENV, ...(token ? { RAILWAY_TOKEN: token } : {}) },
      WEB_CLI_PROBE_TIMEOUT_MS,
    );
    try {
      const status = JSON.parse(result.stdout);
      linked = result.ok && typeof status.id === "string" && typeof status.name === "string";
      if (
        linked &&
        status.name.length <= 150 &&
        !Array.from(status.name as string).some((character) => character.charCodeAt(0) < 32)
      )
        destination = status.name;
    } catch {
      linked = false;
    }
  }
  return { linked, destination };
}

function webProviderDetail(definition: WebProviderDefinition, configPaths: string[]) {
  let detail = definition.deploySummary;
  if (configPaths.length > 0) {
    detail = `Found ${configPaths.join(", ")}. ${definition.deploySummary}`;
  } else if (!definition.guided && !definition.deployTarget) {
    detail = `No configuration file found; the ${definition.label} CLI will deploy this project with its own defaults. ${definition.deploySummary}`;
  }
  return detail;
}

function webConnectionNextStep(
  definition: WebProviderDefinition,
  facts: WebFacts,
  connectionSupported: boolean,
  cliAuth: WebCliAuth,
) {
  if (connectionSupported && !facts.tokenSaved && facts.cliInstalled && cliAuth !== "authenticated")
    return `Sign in to ${definition.label} on this computer, then check again.`;
  return nextStepFor(definition, facts);
}

/** Report each supported host's configuration, CLI, link and credential state. */
export async function inspectWebRelease(
  env: WebReleaseEnvironment,
  cwd: string,
  options?: { cliConnection?: boolean; catalog?: number },
): Promise<WebProviderStatus[]> {
  const extended = (options?.catalog ?? 1) >= 2;
  return Promise.all(
    DEFINITIONS.filter((definition) => extended || ORIGINAL_PROVIDERS.has(definition.id)).map(
      (definition) => inspectProvider(env, cwd, definition, options?.cliConnection === true),
    ),
  );
}

/** Check the CLI's saved account without reading or returning its credentials. */
export async function inspectWebCliAuth(
  env: WebReleaseEnvironment,
  provider: WebProvider,
): Promise<WebCliAuth> {
  if (provider === "replit" || !env.homeDir) return "unknown";
  try {
    const result = await env.run(
      getWebProviderDefinition(provider).cliCommand,
      WEB_ACCOUNT_COMMANDS[provider].auth,
      env.homeDir,
      WEB_NATIVE_ACCOUNT_ENV,
      WEB_CLI_PROBE_TIMEOUT_MS,
    );
    if (!result.ok) return result.errorCode ? "unknown" : "required";
    // These report a signed-out account with a non-zero exit, handled above.
    if (provider === "vercel" || provider === "fly" || provider === "surge")
      return result.stdout.trim() ? "authenticated" : "unknown";
    const user = JSON.parse(result.stdout);
    if (provider === "cloudflare") {
      if (!user || typeof user !== "object") return "unknown";
      return user.loggedIn === false ? "required" : "authenticated";
    }
    return user && (typeof user.id === "string" || typeof user.email === "string")
      ? "authenticated"
      : "unknown";
  } catch {
    return "unknown";
  }
}

export type WebTokenSaveResult =
  | { status: "saved"; message: string }
  | { status: "invalid"; message: string };

/**
 * Save a provider API token under the project's `.amble/store/`. The token stays on the
 * user's computer and is passed to the provider CLI through the environment, never the
 * argument list. Only the result is returned, never the token.
 */
export function saveWebToken(
  env: WebReleaseEnvironment,
  input: { cwd: string; provider: WebProvider; token: string },
): WebTokenSaveResult {
  const definition = getWebProviderDefinition(input.provider);
  const token = input.token.trim();
  if (token.length === 0) {
    return { status: "invalid", message: "The token is empty." };
  }
  // Fly.io prints deploy tokens as `FlyV1 <token>`; that one space belongs to the token.
  const value = input.provider === "fly" ? token.replace(/^FlyV1 /, "") : token;
  if (token.length > 4096 || /\s/.test(value)) {
    return {
      status: "invalid",
      message: "Paste the token exactly as the provider shows it, on one line.",
    };
  }
  if (!env.writeStoreCredential) {
    return { status: "invalid", message: "This host cannot save tokens." };
  }
  env.writeStoreCredential(input.cwd, definition.tokenFileName, `${token}\n`);
  return {
    status: "saved",
    message: `Saved to .amble/store/${definition.tokenFileName} on this computer. It is never uploaded to Amble.`,
  };
}

export interface WebInstallResult {
  status: "completed" | "failed";
  message: string;
}

/** Install one declared CLI recipe. The client sends the recipe id, never a command. */
export async function installWebTool(
  env: WebReleaseEnvironment,
  input: { cwd: string; provider: WebProvider; recipeId: string },
): Promise<WebInstallResult> {
  const definition = getWebProviderDefinition(input.provider);
  const recipe = WEB_INSTALL_RECIPES[input.provider];
  if (!recipe || recipe.recipeId !== input.recipeId) {
    return {
      status: "failed",
      message: `${definition.label} does not offer an installable command-line tool.`,
    };
  }
  if (recipe.command === "brew" && env.platform !== "darwin") {
    return {
      status: "failed",
      message: `Amble installs the ${definition.label} CLI only on macOS with Homebrew. Follow ${definition.label}'s instructions on this computer.`,
    };
  }
  const result = await env.run(recipe.command, recipe.args, env.homeDir ?? input.cwd);
  const tool = recipe.command === "brew" ? "Homebrew" : "npm";
  if (result.ok) {
    return {
      status: "completed",
      message: `Installed the ${definition.label} CLI with ${tool}.`,
    };
  }
  const needs = recipe.command === "brew" ? "Homebrew" : "Node.js, npm";
  return {
    status: "failed",
    message: `Could not install the ${definition.label} CLI. Check ${needs} and installation permissions on this computer.`,
  };
}

export interface WebRunResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  url: string | null;
}

/** Extract the last URL the provider CLI printed, trimming sentence punctuation. */
function extractUrl(output: string): string | null {
  const matches = output.match(/https?:\/\/[^\s"'<>`]+/g);
  if (!matches || matches.length === 0) return null;
  const last = matches[matches.length - 1].replace(/[.,;:)\]]+$/, "");
  return last.length <= 2000 ? last : null;
}

/** The saved token, passed only through the environment. */
function savedTokenEnv(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
): Record<string, string | undefined> {
  const token = readWebToken(env, cwd, definition);
  if (!token) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      `No ${definition.label} token is saved for this project.`,
      `Sign in to ${definition.label} or save an access token, then try again.`,
    );
  }
  return {
    ...Object.fromEntries((definition.clearedWithToken ?? []).map((key) => [key, undefined])),
    [definition.tokenVariable]: token,
  };
}

/** Read the destination again at run time; the files may have changed since the review. */
async function deployArguments(
  env: WebReleaseEnvironment,
  cwd: string,
  definition: WebProviderDefinition,
  nativeAccount: boolean,
): Promise<string[]> {
  const target = definition.deployTarget?.(hostedProject(env, cwd));
  if (target) {
    if (!target.ok) throw new StoreSubmissionError(STORE_SUBMISSION_CODES.notReady, target.reason);
    return target.args;
  }
  if (nativeAccount && !(await inspectProvider(env, cwd, definition, true)).linked)
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      `Choose a ${definition.label} project before publishing.`,
    );
  return definition.deployArgs!;
}

/**
 * Deploy the current project with the provider's own CLI. The provider id is a closed
 * enum; the host builds the command and never accepts one from the client.
 */
export async function runWebRelease(
  env: WebReleaseEnvironment,
  input: {
    cwd: string;
    provider: WebProvider;
    useCliConnection?: boolean;
    authorize?: () => boolean;
  },
): Promise<WebRunResult> {
  const definition = getWebProviderDefinition(input.provider);
  if (definition.guided || (!definition.deployArgs && !definition.deployTarget)) {
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      `${definition.label} deployments run from the provider's workspace.`,
      "Connect this repository to Replit and use Deploy in the Replit workspace.",
    );
  }
  const nativeAccount =
    input.useCliConnection === true &&
    (await inspectWebCliAuth(env, input.provider)) === "authenticated";
  if (input.useCliConnection && !nativeAccount)
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      `The ${definition.label} CLI account could not be verified.`,
      `Sign in to ${definition.label}, then check the connection again.`,
    );
  const credentials = nativeAccount
    ? WEB_NATIVE_ACCOUNT_ENV
    : savedTokenEnv(env, input.cwd, definition);
  const args = await deployArguments(env, input.cwd, definition, nativeAccount);
  if (input.authorize && !input.authorize())
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.webSetupDenied,
      "Publishing access changed. Reconnect and check again.",
    );
  const result = await env.run(definition.cliCommand, args, input.cwd, credentials);
  const combined = `${result.stdout}\n${result.stderr}`;
  return {
    ok: result.ok,
    stdout: result.stdout,
    stderr: result.stderr,
    url: result.ok ? extractUrl(combined) : null,
  };
}
