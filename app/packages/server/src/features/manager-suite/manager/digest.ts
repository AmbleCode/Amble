import { createHash } from "node:crypto";

/** A request identity includes its values, not object insertion order. */
export function managerDigest(value: unknown): string {
  const canonical = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(canonical);
    if (input && typeof input === "object")
      return Object.fromEntries(
        Object.entries(input)
          .filter(([, item]) => item !== undefined)
          .sort(([left], [right]) => {
            if (left < right) return -1;
            if (left > right) return 1;
            return 0;
          })
          .map(([key, item]) => [key, canonical(item)]),
      );
    return input;
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical(value)) ?? "undefined")
    .digest("hex");
}
