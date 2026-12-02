/** Replaces every string leaf type with `string` so locales may translate the literals. */
export type Widen<T> = {
  [K in keyof T]: T[K] extends string ? string : Widen<T[K]>;
};

/**
 * Deep-merges `extra` over `base`; `extra` wins on conflicts. Plain objects merge key by key,
 * everything else (strings, arrays) is replaced.
 */
export function mergeResources<A extends object, B extends object>(base: A, extra: B): A & B {
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(extra)) {
    const current = out[key];
    out[key] =
      typeof value === "object" && value !== null && typeof current === "object" && current !== null
        ? mergeResources(current, value)
        : value;
  }
  return out as A & B;
}
