/**
 * Turns the route outcomes a failed preview connection reports into a plain explanation.
 * The desktop viewer appends `(routes: lan-failed relay-failed)` to the disconnect error;
 * only these exact tokens are read, so no host text reaches the screen.
 */
const OUTCOMES = [
  "lan-not-offered",
  "lan-failed",
  "relay-failed",
  "lan-closed",
  "relay-closed",
] as const;
export type Outcome = (typeof OUTCOMES)[number];

export function parseRouteOutcomes(error: unknown): Outcome[] {
  let text = "";
  if (error instanceof Error) text = error.message;
  else if (typeof error === "string") text = error;
  const list = text.match(/\(routes: ([a-z -]+)\)/)?.[1];
  if (!list) return [];
  return list
    .split(" ")
    .filter((token): token is Outcome => (OUTCOMES as readonly string[]).includes(token));
}

function lanSentence(outcomes: readonly Outcome[]): string | undefined {
  if (outcomes.includes("lan-failed"))
    return "Amble tried the local network first, but the connection to the computer failed.";
  if (outcomes.includes("lan-not-offered"))
    return "The computer did not offer a local network connection, so this device could not connect directly.";
  return undefined;
}

export function describeRouteOutcomes(outcomes: readonly Outcome[]): string | undefined {
  if (outcomes.length === 0) return undefined;
  if (outcomes.includes("lan-closed"))
    return "Amble reached the computer over the local network, but the computer closed the connection before answering. Check that Amble on the computer is up to date and that this device is still paired with it.";
  if (outcomes.includes("relay-closed"))
    return "Amble reached the computer through the Amble relay, but the connection closed before the computer answered. Check that Amble is running on the computer, then try again.";
  const relay = outcomes.includes("relay-failed")
    ? "Amble then tried the Amble relay, which is unavailable or refused the connection."
    : undefined;
  const next = outcomes.includes("lan-failed")
    ? "Check that both devices are on the same network, that Amble is running on the computer, and that its firewall allows Amble."
    : "Check that the computer is reachable and allows local network connections in Settings.";
  return [lanSentence(outcomes), relay, next].filter(Boolean).join(" ");
}

/** The plain explanation for a failed connection error, when it reports which routes were tried. */
export function routeCauseOf(error: unknown): string | undefined {
  return describeRouteOutcomes(parseRouteOutcomes(error));
}

/** A disconnect that reports which routes were tried; the code stays first for existing handlers. */
export function routeFailure(outcomes: readonly Outcome[], cause?: unknown): Error {
  return new Error(`PREVIEW_DISCONNECTED (routes: ${[...new Set(outcomes)].join(" ")})`, {
    cause,
  });
}

/**
 * Wraps a failed web preview channel. Only connection failures are explained: a denial, an
 * update requirement or any other specific error keeps its own message.
 */
export function explainWebChannelFailure(
  error: unknown,
  offer: { direct?: unknown } | undefined,
  earlier: readonly Outcome[],
): unknown {
  const text = error instanceof Error ? error.message : "";
  const specific = text.match(/\b(?:PREVIEW|E2EE)_[A-Z_]+\b/)?.[0];
  if (specific && specific !== "PREVIEW_DISCONNECTED") return error;
  const lan: Outcome = offer?.direct ? "lan-failed" : "lan-not-offered";
  return routeFailure([...earlier, lan, "relay-failed"], error);
}
