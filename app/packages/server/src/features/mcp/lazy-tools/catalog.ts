// Adapted from Rakazo (elie222/rakazo), Apache-2.0. See NOTICE.
import {
  CatalogBuildOptionsSchema,
  JsonObjectSchema,
  MAX_TOOL_DEFINITIONS,
  ToolCallResultSchema,
  ToolDefinitionSchema,
  ToolNameSchema,
  ToolSearchOptionsSchema,
  cloneJsonObject,
  type CatalogBuildOptionsInput,
  type JsonObject,
  type LazyToolErrorCode,
  type ToolCallResult,
  type ToolDefinition,
  type ToolSearchOptionsInput,
  type ToolSearchResult,
  type VisibleCatalog,
} from "./contracts.js";

export class LazyToolError extends Error {
  constructor(
    readonly code: LazyToolErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "LazyToolError";
  }
}

function formatIssues(error: {
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>;
}): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.map((segment) => String(segment)).join(".");
      return path.length > 0 ? `${path}: ${issue.message}` : issue.message;
    })
    .join("; ");
}

function cloneDefinition(definition: ToolDefinition): ToolDefinition {
  const copy: ToolDefinition = {
    name: definition.name,
    description: definition.description,
  };
  if (definition.server !== undefined) copy.server = definition.server;
  if (definition.inputSchema !== undefined) {
    copy.inputSchema = cloneJsonObject(definition.inputSchema);
  }
  if (definition.alwaysLoad !== undefined) copy.alwaysLoad = definition.alwaysLoad;
  if (definition.keywords !== undefined) copy.keywords = [...definition.keywords];
  return copy;
}

/** Validate one tool definition from the server catalog; never accepts trust from callers. */
export function normalizeToolDefinition(input: unknown): ToolDefinition {
  const parsed = ToolDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    throw new LazyToolError(
      "INVALID_ARGS",
      `Invalid tool definition: ${formatIssues(parsed.error)}`,
    );
  }
  const value = parsed.data;
  const normalized: ToolDefinition = {
    name: value.name,
    description: value.description,
  };
  if (value.server !== undefined) normalized.server = value.server;
  if (value.inputSchema !== undefined) {
    normalized.inputSchema = cloneJsonObject(value.inputSchema);
  }
  if (value.alwaysLoad !== undefined) normalized.alwaysLoad = value.alwaysLoad;
  if (value.keywords !== undefined) {
    const seen = new Set<string>();
    const keywords: string[] = [];
    for (const keyword of value.keywords) {
      const key = keyword.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      keywords.push(keyword);
    }
    if (keywords.length > 0) normalized.keywords = keywords;
  }
  return normalized;
}

export function normalizeToolCatalog(tools: unknown): ToolDefinition[] {
  if (!Array.isArray(tools)) {
    throw new LazyToolError("INVALID_ARGS", "Tool catalog must be an array");
  }
  if (tools.length > MAX_TOOL_DEFINITIONS) {
    throw new LazyToolError(
      "INVALID_ARGS",
      `Tool catalog has ${tools.length} definitions, exceeding ${MAX_TOOL_DEFINITIONS}`,
    );
  }
  const normalized: ToolDefinition[] = [];
  const names = new Set<string>();
  for (const raw of tools) {
    const definition = normalizeToolDefinition(raw);
    if (names.has(definition.name)) {
      throw new LazyToolError("INVALID_ARGS", `Duplicate tool name '${definition.name}'`);
    }
    names.add(definition.name);
    normalized.push(definition);
  }
  return normalized;
}

function serializedChars(definition: ToolDefinition): number {
  return JSON.stringify(definition).length;
}

function resolveVisibleOptions(options: CatalogBuildOptionsInput | undefined) {
  const parsed = CatalogBuildOptionsSchema.safeParse(options ?? {});
  if (!parsed.success) {
    throw new LazyToolError(
      "INVALID_ARGS",
      `Invalid catalog options: ${formatIssues(parsed.error)}`,
    );
  }
  return parsed.data;
}

function resolveSearchOptions(options: ToolSearchOptionsInput | undefined) {
  const parsed = ToolSearchOptionsSchema.safeParse(options ?? {});
  if (!parsed.success) {
    throw new LazyToolError(
      "INVALID_ARGS",
      `Invalid search options: ${formatIssues(parsed.error)}`,
    );
  }
  return parsed.data;
}

/**
 * Build the always-visible list under a character budget and count limit. Pinned (alwaysLoad or
 * named in options) tools are always visible in input order, even when that exceeds the budget;
 * `overBudget` reports that state. Other tools fill in input order until the next one would
 * exceed the budget or maxVisibleTools.
 */
export function buildVisibleCatalog(
  tools: unknown,
  options?: CatalogBuildOptionsInput,
): VisibleCatalog {
  const catalog = normalizeToolCatalog(tools);
  const resolved = resolveVisibleOptions(options);
  const pinnedNames = new Set(resolved.alwaysLoadNames);
  for (const definition of catalog) {
    if (definition.alwaysLoad === true) pinnedNames.add(definition.name);
  }
  const pinned: ToolDefinition[] = [];
  const rest: ToolDefinition[] = [];
  for (const definition of catalog) {
    if (pinnedNames.has(definition.name)) pinned.push(definition);
    else rest.push(definition);
  }
  const visible: ToolDefinition[] = [...pinned];
  let used = pinned.reduce((total, definition) => total + serializedChars(definition), 0);
  const deferred: ToolDefinition[] = [];
  for (const definition of rest) {
    if (visible.length >= resolved.maxVisibleTools) {
      deferred.push(definition);
      continue;
    }
    const cost = serializedChars(definition);
    if (used + cost > resolved.budgetChars) {
      deferred.push(definition);
      continue;
    }
    visible.push(definition);
    used += cost;
  }
  return {
    visible,
    deferred,
    bytes: used,
    overBudget: used > resolved.budgetChars,
  };
}

function countOccurrences(haystack: string, token: string): number {
  let count = 0;
  let offset = 0;
  for (;;) {
    const found = haystack.indexOf(token, offset);
    if (found === -1) return count;
    count += 1;
    offset = found + token.length;
  }
}

/**
 * Deterministic search over the server catalog. Every query token must appear in the tool's
 * combined name, description, keywords or server fields. Name matches weigh most, then keywords,
 * server and description; ties break by name so results do not depend on insertion order.
 */
export function searchTools(
  tools: unknown,
  query: string,
  options?: ToolSearchOptionsInput,
): ToolSearchResult[] {
  const catalog = normalizeToolCatalog(tools);
  const resolved = resolveSearchOptions(options);
  if (typeof query !== "string") return [];
  const tokens = query
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 0);
  if (tokens.length === 0 || resolved.limit === 0) return [];

  const matches: ToolSearchResult[] = [];
  for (const definition of catalog) {
    const name = definition.name.toLocaleLowerCase();
    const description = definition.description.toLocaleLowerCase();
    const server = (definition.server ?? "").toLocaleLowerCase();
    const keywords = (definition.keywords ?? []).map((keyword) => keyword.toLocaleLowerCase());
    const combined = [name, description, server, ...keywords].join(" ");
    if (!tokens.every((token) => combined.includes(token))) continue;

    let score = 0;
    for (const token of tokens) {
      score += countOccurrences(name, token) * 10;
      if (keywords.some((keyword) => keyword.includes(token))) score += 5;
      if (server.includes(token)) score += 2;
      score += countOccurrences(description, token);
    }
    matches.push({
      name: definition.name,
      description: definition.description,
      ...(definition.server !== undefined ? { server: definition.server } : {}),
      score,
    });
  }
  matches.sort((left, right) => {
    if (right.score !== left.score) return right.score - left.score;
    if (left.name < right.name) return -1;
    if (left.name > right.name) return 1;
    return 0;
  });
  return matches.slice(0, resolved.limit);
}

/** Exact tool lookup for schema discovery. Returns a clone so callers cannot mutate the catalog. */
export function describeTool(tools: unknown, name: string): ToolDefinition | null {
  const catalog = normalizeToolCatalog(tools);
  if (typeof name !== "string" || !ToolNameSchema.safeParse(name).success) return null;
  const found = catalog.find((definition) => definition.name === name);
  return found ? cloneDefinition(found) : null;
}

export interface LazyToolGatewayOptions {
  tools: readonly unknown[];
  authorize: (toolName: string, args: JsonObject) => boolean | Promise<boolean>;
  invoke?: (toolName: string, args: JsonObject) => unknown | Promise<unknown>;
}

export interface LazyToolGateway {
  visible(options?: CatalogBuildOptionsInput): VisibleCatalog;
  search(query: string, options?: ToolSearchOptionsInput): ToolSearchResult[];
  describe(name: string): ToolDefinition | null;
  call(name: string, args?: unknown): Promise<ToolCallResult>;
}

/**
 * Provider-neutral lazy tool gateway. Definitions come only from the host catalog; every call is
 * re-authorized and validated at call time, so a deferred tool has the same gate as a visible one.
 */
export function createLazyToolGateway(options: LazyToolGatewayOptions): LazyToolGateway {
  const catalog = normalizeToolCatalog(options.tools);
  const byName = new Map(catalog.map((definition) => [definition.name, definition]));
  return {
    visible(buildOptions) {
      return buildVisibleCatalog(catalog, buildOptions);
    },
    search(query, searchOptions) {
      return searchTools(catalog, query, searchOptions);
    },
    describe(name) {
      return describeTool(catalog, name);
    },
    async call(name, args) {
      if (typeof name !== "string" || !byName.has(name)) {
        return ToolCallResultSchema.parse({ ok: false, reason: "UNKNOWN_TOOL" });
      }
      const parsedArgs = JsonObjectSchema.safeParse(args ?? {});
      if (!parsedArgs.success) {
        return ToolCallResultSchema.parse({ ok: false, reason: "INVALID_ARGS" });
      }
      const authorizeArgs = cloneJsonObject(parsedArgs.data);
      let allowed = false;
      try {
        allowed = (await options.authorize(name, authorizeArgs)) === true;
      } catch {
        allowed = false;
      }
      if (!allowed) {
        return ToolCallResultSchema.parse({ ok: false, reason: "DENIED" });
      }
      if (options.invoke === undefined) {
        return ToolCallResultSchema.parse({ ok: false, reason: "NO_EXECUTOR" });
      }
      const invokeArgs = cloneJsonObject(parsedArgs.data);
      const result = await options.invoke(name, invokeArgs);
      return ToolCallResultSchema.parse({ ok: true, result });
    },
  };
}
