// Product name in visible text. Inherited translations and a few labels carry an earlier name; Amble
// shows its own name without editing each string. Identifiers, routes, storage keys and the
// lowercase `paseo` command are not touched: only the capitalized name in a displayed string.
// Some upstream translations glue it to a neighbouring word ("dePaseo", "PaseoCLI"), so the
// replacement is not limited to word boundaries.
export const PRODUCT_NAME = "Amble";

const UPSTREAM_NAME = /Paseo/g;

export function brandText(text: string): string {
  return text.replace(UPSTREAM_NAME, PRODUCT_NAME);
}

type ResourceNode = string | { [key: string]: ResourceNode } | ResourceNode[] | unknown;

const brandedResources = new WeakMap<object, unknown>();

/** Returns a copy of a translation resource with the product name applied to every string. */
export function brandResources<T>(resource: T): T {
  if (typeof resource === "string") return brandText(resource) as unknown as T;
  if (resource === null || typeof resource !== "object") return resource;
  const cached = brandedResources.get(resource);
  if (cached !== undefined) return cached as T;
  const result: ResourceNode = Array.isArray(resource)
    ? resource.map((entry) => brandResources(entry))
    : Object.fromEntries(
        Object.entries(resource as Record<string, unknown>).map(([key, value]) => [
          key,
          brandResources(value),
        ]),
      );
  brandedResources.set(resource, result);
  return result as T;
}
