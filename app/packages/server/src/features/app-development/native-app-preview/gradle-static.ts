/** Conservative literal tokenizer for passive metadata; it never executes Gradle. */
export interface Token {
  kind: "word" | "string" | "symbol";
  value: string;
}
function quoted(
  source: string,
  start: number,
  quote: string,
): { token: Token; next: number } | undefined {
  if (source.startsWith(quote.repeat(3), start)) return undefined;
  let index = start + 1;
  let value = "";
  while (index < source.length && source[index] !== quote) {
    if (source[index] === "\\") {
      value += "\\";
      index++;
    }
    if (index >= source.length || source[index] === "\n") return undefined;
    value += source[index++];
  }
  return index >= source.length ? undefined : { token: { kind: "string", value }, next: index + 1 };
}
export function tokenizeGradle(source: string): Token[] | undefined {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    if (tokens.length >= 8192) return undefined;
    const char = source[index]!;
    if (char === "\n") {
      tokens.push({ kind: "symbol", value: ";" });
      index++;
      continue;
    }
    if (/\s/u.test(char)) {
      index++;
      continue;
    }
    if (source.startsWith("//", index)) {
      const end = source.indexOf("\n", index);
      index = end < 0 ? source.length : end;
      continue;
    }
    if (source.startsWith("/*", index)) {
      const end = source.indexOf("*/", index + 2);
      if (end < 0) return undefined;
      index = end + 2;
      continue;
    }
    if (char === '"' || char === "'") {
      const result = quoted(source, index, char);
      if (!result) return undefined;
      index = result.next;
      tokens.push(result.token);
      continue;
    }
    if (/[A-Za-z_]/u.test(char)) {
      const start = index++;
      while (index < source.length && /[A-Za-z0-9_]/u.test(source[index]!)) index++;
      tokens.push({ kind: "word", value: source.slice(start, index) });
    } else {
      tokens.push({ kind: "symbol", value: char });
      index++;
    }
  }
  return tokens;
}
/** `alias(libs.plugins.<name>)` names a version-catalog plugin, not a computed value. */
function pluginAliasReference(tokens: Token[], index: number): number | undefined {
  if (tokens[index]?.value !== "alias" || tokens[index + 1]?.value !== "(") return undefined;
  const names: string[] = [];
  let cursor = index + 2;
  for (; cursor < tokens.length; cursor++) {
    const token = tokens[cursor]!;
    if (token.kind === "word") names.push(token.value);
    else if (!(token.kind === "symbol" && token.value === ".")) break;
  }
  if (tokens[cursor]?.value !== ")" || names[0] !== "libs" || names[1] !== "plugins")
    return undefined;
  return names.length > 2 ? cursor : undefined;
}
/**
 * Token ranges inside `signingConfigs { ... }`. Signing chooses release keys; it never decides
 * which module or variant can be selected, and a debug preview is not signed with them.
 */
function signingConfigRanges(tokens: Token[]): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  for (let index = 0; index + 1 < tokens.length; index++) {
    if (tokens[index]?.kind !== "word" || tokens[index]?.value !== "signingConfigs") continue;
    if (tokens[index + 1]?.value !== "{") continue;
    let depth = 1;
    let end = index + 2;
    for (; end < tokens.length && depth > 0; end++) {
      if (tokens[end]?.value === "{") depth++;
      if (tokens[end]?.value === "}") depth--;
    }
    if (depth === 0) {
      ranges.push([index + 2, end - 1]);
      index = end - 1;
    }
  }
  return ranges;
}
const unsupported = (tokens: Token[]) => {
  const signing = signingConfigRanges(tokens);
  return tokens.some(
    (token, index) =>
      token.kind === "word" &&
      ["if", "when", "for", "while", "each", "projectDir", "alias", "includeBuild"].includes(
        token.value,
      ) &&
      !(token.value === "alias" && pluginAliasReference(tokens, index) !== undefined) &&
      !signing.some(([start, end]) => index >= start && index < end),
  );
};

function includeAt(tokens: Token[], start: number, result: Set<string>): number | undefined {
  const parenthesized = tokens[start + 1]?.value === "(";
  let index = start + (parenthesized ? 2 : 1);
  let expectValue = true;
  let count = 0;
  for (; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token.value === (parenthesized ? ")" : ";") && token.kind === "symbol") break;
    if (parenthesized && token.value === ";") continue;
    if (expectValue) {
      if (token.kind !== "string" || !/^:[A-Za-z0-9_-]+(?::[A-Za-z0-9_-]+)*$/u.test(token.value))
        return undefined;
      result.add(token.value);
      count++;
      expectValue = false;
    } else {
      if (token.kind !== "symbol" || token.value !== ",") return undefined;
      expectValue = true;
    }
  }
  if (!count || expectValue || (parenthesized && index === tokens.length) || result.size > 32)
    return undefined;
  return index;
}

export function staticGradleModules(
  source: string,
  options?: { expo: boolean },
): string[] | undefined {
  const tokens = tokenizeGradle(source);
  if (!tokens) return undefined;
  // Generated Expo settings use composite builds and autolinking. Only a literal,
  // top-level :app is selectable; arbitrary mappings/flavors remain unsupported.
  if (options?.expo) {
    if (
      !tokens.some(
        (token) => token.kind === "string" && token.value === "expo-autolinking-settings",
      ) ||
      tokens.some((token) => token.kind === "word" && ["projectDir", "alias"].includes(token.value))
    )
      return undefined;
    let depth = 0;
    const result = new Set<string>();
    for (let index = 0; index < tokens.length; index++) {
      if (tokens[index]?.value === "{") depth++;
      if (tokens[index]?.value === "}") depth--;
      if (depth === 0 && tokens[index]?.kind === "word" && tokens[index]?.value === "include") {
        const end = includeAt(tokens, index, result);
        if (end === undefined) return undefined;
        index = end;
      }
    }
    return result.size === 1 && result.has(":app") ? [":app"] : undefined;
  }
  if (unsupported(tokens)) return undefined;
  const result = new Set<string>();
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index]?.kind !== "word" || tokens[index]?.value !== "include") continue;
    const end = includeAt(tokens, index, result);
    if (end === undefined) return undefined;
    index = end;
  }
  return result.size ? [...result] : undefined;
}

/**
 * Plugin ids declared in a version catalog's [plugins] table, keyed by the accessor path Gradle
 * generates (`android-application` becomes `android.application`). Only single-line entries are
 * read; anything else is left out, so an alias the parser cannot resolve stays unsupported.
 */
export function parseVersionCatalogPlugins(source: string): Map<string, string> {
  const plugins = new Map<string, string>();
  let inPlugins = false;
  for (const raw of source.split(/\r?\n/u)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inPlugins = line === "[plugins]";
      continue;
    }
    if (!inPlugins || line === "" || line.startsWith("#")) continue;
    const entry = /^([A-Za-z][A-Za-z0-9_.-]*)\s*=\s*(.+)$/u.exec(line);
    if (!entry) continue;
    const value = entry[2]!.trim();
    const table = /^\{[^}]*\bid\s*=\s*"([^"]+)"[^}]*\}$/u.exec(value);
    const short = /^"([^":]+):[^"]*"$/u.exec(value);
    const id = table?.[1] ?? short?.[1];
    if (id) plugins.set(entry[1]!.replace(/[-_]/gu, "."), id);
  }
  return plugins;
}

function catalogAliasPlugin(
  tokens: Token[],
  index: number,
  depth: number,
  pluginsDepth: number | undefined,
  catalog: ReadonlyMap<string, string> | undefined,
): boolean {
  if (!catalog || pluginsDepth === undefined || depth !== pluginsDepth) return false;
  const end = pluginAliasReference(tokens, index);
  if (end === undefined) return false;
  if (tokens[end + 1]?.value === "apply" && tokens[end + 2]?.value === "false") return false;
  const names = tokens
    .slice(index + 2, end)
    .filter((token) => token.kind === "word")
    .map((token) => token.value)
    .slice(2);
  return catalog.get(names.join(".")) === "com.android.application";
}
function blockPlugin(
  tokens: Token[],
  index: number,
  depth: number,
  pluginsDepth: number | undefined,
): boolean {
  if (pluginsDepth === undefined || depth !== pluginsDepth || tokens[index]?.value !== "id")
    return false;
  const value = tokens[index + 1]?.value === "(" ? tokens[index + 2] : tokens[index + 1];
  return value?.kind === "string" && value.value === "com.android.application";
}
function appliedPlugin(tokens: Token[], index: number, depth: number): boolean {
  if (
    depth !== 0 ||
    tokens[index]?.value !== "apply" ||
    tokens[index + 1]?.value !== "plugin" ||
    tokens[index + 2]?.value !== ":"
  )
    return false;
  const value = tokens[index + 3];
  return value?.kind === "string" && value.value === "com.android.application";
}
function applicationPlugin(tokens: Token[], catalog?: ReadonlyMap<string, string>): boolean {
  let depth = 0;
  let pluginsDepth: number | undefined;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token.value === "{" && token.kind === "symbol") {
      depth++;
      continue;
    }
    if (token.value === "}" && token.kind === "symbol") {
      depth--;
      continue;
    }
    if (token.kind !== "word") continue;
    if (token.value === "plugins" && tokens[index + 1]?.value === "{" && depth === 0)
      pluginsDepth = depth + 1;
    if (
      blockPlugin(tokens, index, depth, pluginsDepth) ||
      appliedPlugin(tokens, index, depth) ||
      catalogAliasPlugin(tokens, index, depth, pluginsDepth, catalog)
    )
      return true;
  }
  return false;
}

const APPLICATION_ID = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/u;
const FLAVOR_NAME = /^[A-Za-z][A-Za-z0-9_]*$/u;

function blockRange(tokens: Token[], name: string): [number, number] | undefined {
  for (let index = 0; index + 1 < tokens.length; index++) {
    if (tokens[index]?.kind !== "word" || tokens[index]?.value !== name) continue;
    if (tokens[index + 1]?.value !== "{") continue;
    let depth = 1;
    for (let end = index + 2; end < tokens.length; end++) {
      if (tokens[end]?.value === "{") depth++;
      if (tokens[end]?.value === "}" && --depth === 0) return [index + 2, end];
    }
    return undefined;
  }
  return undefined;
}

function literalApplicationId(
  tokens: Token[],
  start: number,
  end: number,
): string | null | undefined {
  let result: string | null = null;
  for (let index = start; index < end; index++) {
    if (tokens[index]?.kind !== "word" || tokens[index]?.value !== "applicationId") continue;
    const offset = tokens[index + 1]?.value === "=" ? 2 : 1;
    const value = tokens[index + offset];
    const next = tokens[index + offset + 1];
    if (
      value?.kind !== "string" ||
      !APPLICATION_ID.test(value.value) ||
      (next && ![";", "}"].includes(next.value))
    )
      return undefined;
    if (result !== null) return undefined;
    result = value.value;
  }
  return result;
}

function staticFlavorBody(tokens: Token[], start: number, end: number): string | null | undefined {
  let dimension: string | null = null;
  for (let index = start; index < end; index++) {
    const token = tokens[index];
    if (token?.kind !== "word") continue;
    if (token.value === "applicationId") continue;
    if (token.value === "dimension") {
      const value = tokens[index + 1];
      if (value?.kind !== "string" || !FLAVOR_NAME.test(value.value) || dimension !== null)
        return undefined;
      dimension = value.value;
      index++;
      continue;
    }
    return undefined;
  }
  return dimension;
}

function readFlavor(
  tokens: Token[],
  start: number,
  limit: number,
):
  | { next: number; name: string; applicationId: string | null; dimension: string | null }
  | undefined {
  const name = tokens[start];
  if (name?.kind !== "word" || !FLAVOR_NAME.test(name.value) || tokens[start + 1]?.value !== "{")
    return undefined;
  let depth = 1;
  let end = start + 2;
  for (; end < limit; end++) {
    if (tokens[end]?.value === "{") depth++;
    if (tokens[end]?.value === "}" && --depth === 0) break;
  }
  if (end >= limit) return undefined;
  const applicationId = literalApplicationId(tokens, start + 2, end);
  const dimension = staticFlavorBody(tokens, start + 2, end);
  if (applicationId === undefined || dimension === undefined) return undefined;
  return { next: end + 1, name: name.value, applicationId, dimension };
}

function flavorIds(
  tokens: Token[],
  flavors: [number, number],
):
  | { dynamic: true; applicationId: null; variants: [] }
  | {
      dynamic: false;
      applicationId: string | null;
      variants: { name: string; applicationId: string | null }[];
    } {
  const variants: { name: string; applicationId: string | null }[] = [];
  let dimension: string | null | undefined;
  let index = flavors[0];
  while (index < flavors[1]) {
    if (tokens[index]?.kind === "symbol" && [";", ","].includes(tokens[index]!.value)) {
      index++;
      continue;
    }
    const flavor = readFlavor(tokens, index, flavors[1]);
    if (!flavor || variants.length >= 32)
      return { dynamic: true, applicationId: null, variants: [] };
    if (dimension === undefined) dimension = flavor.dimension;
    else if (dimension !== flavor.dimension)
      return { dynamic: true, applicationId: null, variants: [] };
    variants.push({ name: flavor.name, applicationId: flavor.applicationId });
    index = flavor.next;
  }
  return { dynamic: false, applicationId: null, variants };
}

function applicationIds(tokens: Token[]): {
  dynamic: boolean;
  applicationId: string | null;
  variants: { name: string; applicationId: string | null }[];
} {
  let dynamic = unsupported(tokens);
  const defaultConfig = blockRange(tokens, "defaultConfig");
  const literalDefaultId = defaultConfig ? literalApplicationId(tokens, ...defaultConfig) : null;
  const applicationId = literalDefaultId ?? null;
  if (defaultConfig && literalDefaultId === undefined) dynamic = true;
  const flavors = blockRange(tokens, "productFlavors");
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index]?.kind !== "word" || tokens[index]?.value !== "applicationId") continue;
    const inDefault = defaultConfig && index >= defaultConfig[0] && index < defaultConfig[1];
    const inFlavors = flavors && index >= flavors[0] && index < flavors[1];
    if (!inDefault && !inFlavors) dynamic = true;
  }
  if (!flavors) return { dynamic, applicationId, variants: [] };
  const parsed = flavorIds(tokens, flavors);
  if (parsed.dynamic) return { dynamic: true, applicationId: null, variants: [] };
  return { dynamic, applicationId, variants: parsed.variants };
}

export function staticAndroidApplication(
  source: string,
  options?: { catalogPlugins?: ReadonlyMap<string, string> },
): {
  application: boolean;
  dynamic: boolean;
  applicationId: string | null;
  variants: { name: string; applicationId: string | null }[];
} {
  const tokens = tokenizeGradle(source);
  if (!tokens) return { application: false, dynamic: true, applicationId: null, variants: [] };
  const ids = applicationIds(tokens);
  return {
    application: applicationPlugin(tokens, options?.catalogPlugins),
    dynamic: ids.dynamic,
    applicationId: ids.applicationId,
    variants: ids.variants,
  };
}

/** `[versions]` entries of a version catalog whose value is a plain string, keyed by dotted name. */
export function parseVersionCatalogVersions(source: string): Map<string, string> {
  const versions = new Map<string, string>();
  let inVersions = false;
  for (const raw of source.split(/\r?\n/u)) {
    const line = raw.trim();
    if (line.startsWith("[")) {
      inVersions = line === "[versions]";
      continue;
    }
    if (!inVersions || line === "" || line.startsWith("#")) continue;
    const entry = /^([A-Za-z][A-Za-z0-9_.-]*)\s*=\s*"([^"]{1,64})"\s*(?:#.*)?$/u.exec(line);
    if (entry) versions.set(entry[1]!.replace(/[-_]/gu, "."), entry[2]!);
  }
  return versions;
}

function digitsAt(tokens: Token[], start: number): number | null {
  let value = "";
  let index = start;
  while (tokens[index]?.kind === "symbol" && /^[0-9]$/u.test(tokens[index]!.value)) {
    value += tokens[index]!.value;
    index++;
  }
  const number = Number(value);
  return value !== "" && value.length <= 3 && Number.isSafeInteger(number) && number > 0
    ? number
    : null;
}

function releaseCompileSdk(tokens: Token[], index: number): number | null {
  // compileSdk { version = release(36) }
  const release = tokens.findIndex(
    (entry, offset) =>
      offset > index &&
      offset < index + 12 &&
      entry.kind === "word" &&
      entry.value === "release" &&
      tokens[offset + 1]?.value === "(",
  );
  return release >= 0 ? digitsAt(tokens, release + 2) : null;
}

function catalogCompileSdk(
  tokens: Token[],
  cursor: number,
  catalogVersions: ReadonlyMap<string, string> | undefined,
): number | null {
  // compileSdk = libs.versions.<name>.get().toInt()
  const words: string[] = [];
  let next = cursor;
  while (tokens[next]?.kind === "word" || tokens[next]?.value === ".") {
    if (tokens[next]!.kind === "word") words.push(tokens[next]!.value);
    next++;
    // Empty call parentheses, as in `.get().toInt()`.
    if (tokens[next]?.value === "(" && tokens[next + 1]?.value === ")") next += 2;
  }
  const [catalog, section, ...name] = words;
  const tail = name.slice(-2);
  const converted = tail[0] === "get" && ["toInt", "toInteger"].includes(tail[1] ?? "");
  if (!catalog || section !== "versions" || !converted) return null;
  const value = catalogVersions?.get(name.slice(0, -2).join(".").replace(/[-_]/gu, "."));
  return value && /^\d{1,3}$/u.test(value) ? Number(value) || null : null;
}

function declaredCompileSdk(
  tokens: Token[],
  index: number,
  catalogVersions: ReadonlyMap<string, string> | undefined,
): number | null {
  let cursor = index + 1;
  if (tokens[cursor]?.value === "=" || tokens[cursor]?.value === "(") cursor++;
  if (tokens[index + 1]?.value === "{") return releaseCompileSdk(tokens, index);
  return digitsAt(tokens, cursor) ?? catalogCompileSdk(tokens, cursor, catalogVersions);
}

/**
 * The compileSdk a module declares as a literal or as a plain version-catalog string, read without
 * running Gradle. Anything computed, conditional or unresolved returns null so the caller falls back
 * to the platform the toolchain already provides.
 */
export function staticCompileSdk(
  source: string,
  catalogVersions?: ReadonlyMap<string, string>,
): number | null {
  const tokens = tokenizeGradle(source);
  if (!tokens) return null;
  const found = new Set<number>();
  tokens.forEach((token, index) => {
    if (
      token.kind !== "word" ||
      (token.value !== "compileSdk" && token.value !== "compileSdkVersion")
    )
      return;
    const value = declaredCompileSdk(tokens, index, catalogVersions);
    if (value !== null) found.add(value);
  });
  return found.size === 1 ? [...found][0]! : null;
}

export function isBundledExpoApplication(source: string): boolean {
  const tokens = tokenizeGradle(source);
  if (!tokens || !applicationPlugin(tokens)) return false;
  if (
    tokens.some(
      (token) =>
        token.kind === "word" &&
        ["productFlavors", "applicationVariants", "androidComponents"].includes(token.value),
    )
  )
    return false;
  return tokens.some(
    (token, index) =>
      token.kind === "word" &&
      token.value === "bundleCommand" &&
      tokens[index + 1]?.value === "=" &&
      tokens[index + 2]?.kind === "string" &&
      tokens[index + 2]?.value === "export:embed",
  );
}
