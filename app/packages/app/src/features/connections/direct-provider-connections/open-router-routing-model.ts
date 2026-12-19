import {
  OpenRouterRoutingConfigSchema,
  type OpenRouterRouting,
  type OpenRouterRoutingConfig,
} from "@getpaseo/protocol/openrouter-routing";

/**
 * Form state for one OpenRouter key profile's provider routing. The connection sheet owns
 * the saved host value; this module only maps between readable fields and the typed protocol
 * shape, so validation is testable without rendering.
 */
export interface OpenRouterRoutingFormState {
  sort: "" | "price" | "throughput" | "latency";
  sortPartition: "" | "model" | "none";
  only: string;
  ignore: string;
  order: string;
  requireParameters: "" | "true" | "false";
  dataCollection: "" | "allow" | "deny";
  allowFallbacks: "" | "true" | "false";
  /** One model per line: `model-id: only=a,b; sort=price; data_collection=deny`. */
  modelOverrides: string;
}

export function emptyOpenRouterRoutingForm(): OpenRouterRoutingFormState {
  return {
    sort: "",
    sortPartition: "",
    only: "",
    ignore: "",
    order: "",
    requireParameters: "",
    dataCollection: "",
    allowFallbacks: "",
    modelOverrides: "",
  };
}

function linesToList(text: string): string[] | undefined {
  const list = [
    ...new Set(
      text
        .split(/[\n,]+/)
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
  return list.length > 0 ? list : undefined;
}

function listToText(list: string[] | undefined): string {
  return (list ?? []).join("\n");
}

function boolField(value: string): boolean | null {
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function formatRoutingFields(routing: OpenRouterRouting): string {
  const fields: string[] = [];
  if (routing.sort !== undefined) {
    fields.push(
      typeof routing.sort === "string"
        ? `sort=${routing.sort}`
        : `sort=${routing.sort.by}${routing.sort.partition ? `:${routing.sort.partition}` : ""}`,
    );
  }
  if (routing.only) fields.push(`only=${routing.only.join(",")}`);
  if (routing.ignore) fields.push(`ignore=${routing.ignore.join(",")}`);
  if (routing.order) fields.push(`order=${routing.order.join(",")}`);
  if (routing.require_parameters !== undefined)
    fields.push(`require_parameters=${routing.require_parameters}`);
  if (routing.data_collection !== undefined)
    fields.push(`data_collection=${routing.data_collection}`);
  if (routing.allow_fallbacks !== undefined)
    fields.push(`allow_fallbacks=${routing.allow_fallbacks}`);
  return fields.join("; ");
}

function routingIsEmpty(routing: OpenRouterRoutingConfig): boolean {
  return (
    !routing.sort &&
    !routing.only?.length &&
    !routing.ignore?.length &&
    !routing.order?.length &&
    routing.require_parameters === undefined &&
    routing.data_collection === undefined &&
    routing.allow_fallbacks === undefined &&
    Object.keys(routing.models ?? {}).length === 0
  );
}

function parseSortValue(value: string): { sort?: OpenRouterRouting["sort"]; error: string | null } {
  const [by, partition] = value.split(":");
  if (by !== "price" && by !== "throughput" && by !== "latency") {
    return { error: "sort must be price, throughput or latency." };
  }
  if (partition && partition !== "model" && partition !== "none") {
    return { error: "sort partition must be model or none." };
  }
  const parsedPartition = partition === "model" || partition === "none" ? partition : undefined;
  return { sort: parsedPartition ? { by, partition: parsedPartition } : by, error: null };
}

function parseProviderListValue(value: string): { list?: string[]; error: string | null } {
  const list = value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return list.length > 0 ? { list, error: null } : { error: "Enter at least one provider." };
}

function applyRoutingField(
  routing: Record<string, unknown>,
  key: string,
  value: string,
): string | null {
  if (key === "sort") {
    const parsed = parseSortValue(value);
    if (parsed.sort !== undefined) routing.sort = parsed.sort;
    return parsed.error;
  }
  if (key === "only" || key === "ignore" || key === "order") {
    const parsed = parseProviderListValue(value);
    if (parsed.list) routing[key] = parsed.list;
    return parsed.error;
  }
  if (key === "require_parameters" || key === "allow_fallbacks") {
    const parsed = boolField(value);
    if (parsed !== null) routing[key] = parsed;
    return parsed === null ? `${key} must be true or false.` : null;
  }
  if (key === "data_collection") {
    if (value !== "allow" && value !== "deny") return "data_collection must be allow or deny.";
    routing.data_collection = value;
    return null;
  }
  return `Unknown routing field: ${key}.`;
}

function routingFieldsFromLine(text: string): {
  routing: OpenRouterRouting;
  error: string | null;
} {
  const routing: Record<string, unknown> = {};
  if (!text.trim()) return { routing: routing as OpenRouterRouting, error: null };
  for (const rawPart of text.split(";")) {
    const part = rawPart.trim();
    if (!part) continue;
    const separator = part.indexOf("=");
    if (separator <= 0) {
      return {
        routing: routing as OpenRouterRouting,
        error: "Use key=value pairs separated by ;.",
      };
    }
    const error = applyRoutingField(
      routing,
      part.slice(0, separator).trim(),
      part.slice(separator + 1).trim(),
    );
    if (error) return { routing: routing as OpenRouterRouting, error };
  }
  return { routing: routing as OpenRouterRouting, error: null };
}

function parseModelOverrides(text: string): {
  models: Record<string, OpenRouterRouting>;
  error: string | null;
} {
  const models: Record<string, OpenRouterRouting> = {};
  for (const [index, rawLine] of text.split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator <= 0) {
      return { models, error: `Line ${index + 1}: use model-id: key=value; ...` };
    }
    const model = line.slice(0, separator).trim();
    const parsed = routingFieldsFromLine(line.slice(separator + 1));
    if (parsed.error) return { models, error: `Line ${index + 1}: ${parsed.error}` };
    if (model.length === 0) return { models, error: `Line ${index + 1}: enter a model id.` };
    if (Object.keys(parsed.routing).length === 0) {
      return { models, error: `Line ${index + 1}: add at least one routing option.` };
    }
    models[model] = parsed.routing;
  }
  return { models, error: null };
}

export function openRouterRoutingFormFromUnknown(value: unknown): OpenRouterRoutingFormState {
  const parsed = OpenRouterRoutingConfigSchema.safeParse(value);
  if (!parsed.success) return emptyOpenRouterRoutingForm();
  const config = parsed.data;
  const sort = config.sort;
  const sortBy = typeof sort === "string" ? sort : (sort?.by ?? "");
  const partition = typeof sort === "object" && sort.partition ? sort.partition : "";
  return {
    sort: sortBy,
    sortPartition: partition,
    only: listToText(config.only),
    ignore: listToText(config.ignore),
    order: listToText(config.order),
    requireParameters:
      config.require_parameters === undefined ? "" : config.require_parameters ? "true" : "false",
    dataCollection: config.data_collection ?? "",
    allowFallbacks:
      config.allow_fallbacks === undefined ? "" : config.allow_fallbacks ? "true" : "false",
    modelOverrides: Object.entries(config.models ?? {})
      .map(([model, routing]) => `${model}: ${formatRoutingFields(routing)}`)
      .join("\n"),
  };
}

export function openRouterRoutingFromForm(state: OpenRouterRoutingFormState): {
  config: OpenRouterRoutingConfig | null;
  error: string | null;
} {
  const routing: Record<string, unknown> = {};
  if (state.sort) {
    routing.sort = state.sortPartition
      ? { by: state.sort, partition: state.sortPartition }
      : state.sort;
  }
  const only = linesToList(state.only);
  if (only) routing.only = only;
  const ignore = linesToList(state.ignore);
  if (ignore) routing.ignore = ignore;
  const order = linesToList(state.order);
  if (order) routing.order = order;
  if (state.requireParameters) routing.require_parameters = state.requireParameters === "true";
  if (state.dataCollection) routing.data_collection = state.dataCollection;
  if (state.allowFallbacks) routing.allow_fallbacks = state.allowFallbacks === "true";
  const modelResult = parseModelOverrides(state.modelOverrides);
  if (modelResult.error) return { config: null, error: modelResult.error };
  if (Object.keys(modelResult.models).length > 0) routing.models = modelResult.models;
  const parsed = OpenRouterRoutingConfigSchema.safeParse(routing);
  if (!parsed.success) {
    return {
      config: null,
      error: parsed.error.issues[0]?.message ?? "Check the OpenRouter routing values.",
    };
  }
  return { config: routingIsEmpty(parsed.data) ? {} : parsed.data, error: null };
}
