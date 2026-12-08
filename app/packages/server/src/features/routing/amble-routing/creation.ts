import {
  LYRE_ROUTING_DIAGNOSTIC_CODES,
  LYRE_ROUTING_PROVIDER_ID,
  LYRE_ROUTING_STRATEGIES,
  parseAmbleRoutingStrategy,
  type AmbleRoutingStrategy,
} from "@getpaseo/protocol/amble-routing";
import { stripRoutingLabels } from "./chat-state.js";

/** Host-only record that a new chat starts routed. It never travels on the wire or in labels. */
export interface RoutingEnrollment {
  entryId: string;
  /** The service of the first entry; it already holds the chat, so no disclosure is needed. */
  service: string;
  modeCeiling?: number;
  /** How the chat picks its starting entry on later requests. */
  strategy: AmbleRoutingStrategy;
}

/** Where a new routed chat starts, resolved from the saved list at creation time. */
export interface RoutingStart {
  providerId: string;
  modelId: string | undefined;
  /** The entry's saved default permission mode. */
  modeId?: string | undefined;
  strategy: AmbleRoutingStrategy;
  enrollment: RoutingEnrollment;
}

export class AmbleRoutingCreationError extends Error {
  readonly code = LYRE_ROUTING_DIAGNOSTIC_CODES.UNAVAILABLE;
  constructor(message = "Add at least one available connection to Amble Routing first.") {
    super(message);
    this.name = "AmbleRoutingCreationError";
  }
}

/** "amble-routing" or "amble-routing/<ignored model>", the forms creation paths accept. */
export function isRoutingProvider(provider: string | undefined): boolean {
  const base = provider?.trim().split("/", 1)[0];
  return base === LYRE_ROUTING_PROVIDER_ID;
}

function requireStart(start: RoutingStart | null): RoutingStart {
  if (!start) throw new AmbleRoutingCreationError();
  return start;
}

export interface RoutedCreation<T> {
  input: T;
  /** Set only when the request asked for `amble-routing`. */
  routing: RoutingEnrollment | undefined;
  savedModeId?: string | undefined;
}

/**
 * Session-shaped creation (`config.provider`, `labels`). Caller-supplied `lyre.routing.*` labels
 * are always dropped: routing state is host storage. Any other provider passes through, so the
 * real entry provider goes through every later admission check.
 */
export function routeSessionCreation<
  T extends {
    config: { provider: string; model?: string | undefined };
    labels?: Record<string, string> | undefined;
  },
>(
  input: T,
  resolveStart: (strategy: AmbleRoutingStrategy) => RoutingStart | null,
): RoutedCreation<T> {
  const clean = input.labels ? { ...input, labels: stripRoutingLabels(input.labels) } : input;
  if (!isRoutingProvider(input.config.provider)) return { input: clean, routing: undefined };
  const strategy = parseAmbleRoutingStrategy(input.config.model);
  const start = requireStart(resolveStart(strategy));
  return {
    input: {
      ...clean,
      // The picker's mode and thinking ids belong to the placeholder, not the real provider. The
      // starting entry's saved default mode replaces them; the caller validates it before use.
      config: {
        ...input.config,
        provider: start.providerId,
        model: start.modelId,
        modeId: start.modeId,
        thinkingOptionId: undefined,
      },
    },
    routing: start.enrollment,
  };
}

/**
 * `amble-routing`, `amble-routing/<mode>` or the model-id spelling `amble-routing/amble-routing:<mode>`.
 * An unknown mode is an error rather than a silent fall back to priority.
 */
function parseMcpStrategy(provider: string): AmbleRoutingStrategy {
  const separator = provider.indexOf("/");
  if (separator < 0) return "priority";
  const requested = provider.slice(separator + 1).trim();
  if (!requested) return "priority";
  const mode = requested.startsWith(`${LYRE_ROUTING_PROVIDER_ID}:`)
    ? requested.slice(LYRE_ROUTING_PROVIDER_ID.length + 1)
    : requested;
  if (!(LYRE_ROUTING_STRATEGIES as readonly string[]).includes(mode))
    throw new AmbleRoutingCreationError(
      `Unknown Amble Routing mode '${requested.slice(0, 60)}'. Use one of: ${LYRE_ROUTING_STRATEGIES.join(", ")}.`,
    );
  return mode as AmbleRoutingStrategy;
}

/** MCP-shaped creation (`provider` or `provider/model`, optional `labels`). */
export function routeMcpCreation<
  T extends { provider: string; labels?: Record<string, string> | undefined },
>(
  input: T,
  resolveStart: (strategy: AmbleRoutingStrategy) => RoutingStart | null,
): RoutedCreation<T> {
  const clean = input.labels ? { ...input, labels: stripRoutingLabels(input.labels) } : input;
  if (!isRoutingProvider(input.provider)) return { input: clean, routing: undefined };
  const strategy = parseMcpStrategy(input.provider.trim());
  const start = requireStart(resolveStart(strategy));
  return {
    input: {
      ...clean,
      provider: start.modelId ? `${start.providerId}/${start.modelId}` : start.providerId,
    },
    routing: start.enrollment,
    ...(start.modeId ? { savedModeId: start.modeId } : {}),
  };
}
