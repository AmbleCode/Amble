// Masks credential-shaped text in what a guest is shown. The Owner's own chat is never changed.
// Matching is by shape and best effort (features/safety/secret-redaction): it is not a promise that
// a guest sees no secret, and a guest who can send can still ask the agent to print one.
import { redactForArchive } from "../../safety/secret-redaction/index.js";

/** A guest row, or any part of one, with secrets masked. The shape is kept. */
export function maskForGuest<T>(value: T): T {
  return mask(value) as T;
}

function mask(value: unknown): unknown {
  if (typeof value === "string") return redactForArchive(value);
  if (Array.isArray(value)) return value.map(mask);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      // A field's lines are read together: a private key spans many of them.
      key === "lines" && Array.isArray(entry) && entry.length > 0
        ? redactForArchive(entry.join("\n")).split("\n")
        : mask(entry),
    ]),
  );
}
