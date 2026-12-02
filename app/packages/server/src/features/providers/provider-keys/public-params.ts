/** A param name that marks a credential, or a container of them. */
const SECRET_NAME =
  /key|token|secret|passw|credential|authori[sz]ation|cookie|bearer|headers|^env$/i;
/** Names that match above and hold a provider's name, which the settings screens show. */
const PUBLIC_NAMES = new Set(["ambleDirectKeyProvider"]);

function urlCarriesSecret(value: string): boolean {
  try {
    const url = new URL(value);
    return Boolean(url.username || url.password || url.search || url.hash);
  } catch {
    return false;
  }
}

/** The part of one param a client may see, or `undefined` when none of it may be sent. */
function publicValue(name: string, value: unknown): unknown {
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (SECRET_NAME.test(name) && !PUBLIC_NAMES.has(name)) return undefined;
  if (typeof value === "string") return urlCarriesSecret(value) ? undefined : value;
  if (Array.isArray(value)) {
    // A save replaces an array whole, so a partly hidden one is not sent at all: the client then
    // cannot write it back without its secrets.
    const intact = value.every(
      (item) => JSON.stringify(publicValue("", item)) === JSON.stringify(item),
    );
    return intact ? value : undefined;
  }
  if (typeof value === "object") return publicEntries(value as Record<string, unknown>);
  return undefined;
}

function publicEntries(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values)
      .map(([name, value]) => [name, publicValue(name, value)] as const)
      .filter(([, value]) => value !== undefined),
  );
}

/**
 * Provider params without their credentials. The decision is by name (and by credentials inside a
 * URL), so a secret stored under an unrelated name is not recognized.
 */
export function publicProviderParams(
  params: Record<string, unknown> | undefined,
): Record<string, unknown> | undefined {
  return params ? publicEntries(params) : params;
}
