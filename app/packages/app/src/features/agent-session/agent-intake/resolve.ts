import { getForgeDefinitionOrNeutral } from "@getpaseo/protocol/forge-manifest";
import { ForgeSearchItemSchema, type ForgeSearchKind } from "@getpaseo/protocol/messages";
import { parseForgeAuthState } from "@/git/forge";
import { parseAgentIntakeSource, type AgentIntakeParseInput } from "./reference";
import { buildAgentIntakeSeed } from "./seed";
import type {
  AgentIntakeReference,
  AgentIntakeResolution,
  AgentIntakeSummary,
  AgentIntakeUnavailable,
} from "./types";

/** The subset of the daemon client intake needs; held narrow so it is testable. */
export interface AgentIntakeForgeSearchPayload {
  items: unknown[];
  authState?: unknown;
  error: string | null;
}

export interface AgentIntakeForgeSearchClient {
  searchForge(options: {
    cwd: string;
    query: string;
    limit?: number;
    kinds?: ForgeSearchKind[];
  }): Promise<AgentIntakeForgeSearchPayload>;
}

export interface ResolveAgentIntakeOptions extends AgentIntakeParseInput {
  /** Host client used to resolve through the existing forge search RPC. */
  client: AgentIntakeForgeSearchClient | null;
  /** Workspace checkout the reference is resolved against. */
  cwd: string;
  /** Bounded page size for the resolution search. */
  limit?: number;
}

export const AGENT_INTAKE_RESOLVE_LIMIT = 20;

/**
 * Resolve a linked issue/change-request/message into a bounded task seed.
 *
 * Forge references go through the existing `forge.search.request` RPC, which
 * the server routes to the registered forge adapters; this feature never talks
 * to a forge directly and never carries credentials. Every failure is a typed,
 * non-throwing denial so the caller can show the real next step.
 */
export async function resolveAgentIntake(
  options: ResolveAgentIntakeOptions,
): Promise<AgentIntakeResolution> {
  const parsed = parseAgentIntakeSource(options);
  if (parsed.status === "unavailable") {
    return parsed;
  }
  const source = parsed.source;

  if (source.kind === "message") {
    return {
      status: "resolved",
      source,
      reference: null,
      summary: null,
      seed: buildAgentIntakeSeed(source, null),
    };
  }

  if (!options.client) {
    return unavailable(
      "unreachable",
      "Connect to the host to resolve the linked reference.",
      source.reference.host,
    );
  }

  let payload: AgentIntakeForgeSearchPayload;
  try {
    payload = await options.client.searchForge({
      cwd: options.cwd,
      query: String(source.reference.number),
      limit: options.limit ?? AGENT_INTAKE_RESOLVE_LIMIT,
      kinds: [source.reference.kind],
    });
  } catch {
    return unavailable(
      "unreachable",
      `Could not reach ${displayName(source.reference.forge)}. Check your connection and try again.`,
      source.reference.host,
    );
  }

  const authState = parseForgeAuthState(payload.authState);
  if (authState && authState !== "authenticated") {
    return authFailure(authState, source.reference, payload.error);
  }

  const items = payload.items.flatMap((item) => {
    const parsedItem = ForgeSearchItemSchema.safeParse(item);
    return parsedItem.success ? [parsedItem.data] : [];
  });
  const match = items.find(
    (item) => item.number === source.reference.number && item.kind === source.reference.kind,
  );
  if (!match) {
    if (payload.error) {
      return unavailable(
        "unreachable",
        `${displayName(source.reference.forge)} returned an error while resolving this reference.`,
        source.reference.host,
      );
    }
    return unavailable(
      "not_found",
      `Could not find this ${noun(source.reference)} in ${source.reference.host}/${source.reference.projectPath}. Check the link and that you have access.`,
      source.reference.host,
    );
  }

  // A daemon that reports the real forge id (e.g. self-hosted Forgejo) wins
  // over the client's route-shape guess, so the seed is labelled accurately.
  const reference: AgentIntakeReference = match.forge
    ? { ...source.reference, forge: match.forge }
    : source.reference;
  const resolvedSource = { ...source, reference };
  const summary: AgentIntakeSummary = {
    title: match.title,
    state: match.state,
    labels: match.labels,
    url: match.url,
    body: match.body ?? null,
  };

  return {
    status: "resolved",
    source: resolvedSource,
    reference,
    summary,
    seed: buildAgentIntakeSeed(resolvedSource, summary),
  };
}

function authFailure(
  authState: "unauthenticated" | "cli_missing" | "no_remote" | "error",
  reference: AgentIntakeReference,
  error: string | null,
): AgentIntakeUnavailable {
  const definition = getForgeDefinitionOrNeutral(reference.forge);
  const name = definition.displayName;
  switch (authState) {
    case "cli_missing": {
      const cli = definition.signIn?.cli;
      return unavailable(
        "cli_missing",
        cli
          ? `Install the ${cli} CLI and sign in to ${name} to read this ${noun(reference)}.`
          : `Install and sign in to the ${name} CLI to read this ${noun(reference)}.`,
        reference.host,
      );
    }
    case "unauthenticated":
      return unavailable(
        "unauthenticated",
        `Sign in to ${name} to read this ${noun(reference)}.`,
        reference.host,
      );
    case "no_remote":
      return unavailable(
        "no_remote",
        `This workspace has no ${name} remote that can resolve the reference.`,
        reference.host,
      );
    case "error":
      return unavailable(
        "unreachable",
        error
          ? `${name} could not resolve this reference right now. Try again shortly.`
          : `${name} could not be reached. Try again shortly.`,
        reference.host,
      );
  }
}

function displayName(forge: string): string {
  return getForgeDefinitionOrNeutral(forge).displayName;
}

function noun(reference: AgentIntakeReference): string {
  return reference.kind === "change_request"
    ? getForgeDefinitionOrNeutral(reference.forge).changeRequestNoun
    : "issue";
}

function unavailable(
  code: AgentIntakeUnavailable["code"],
  message: string,
  host?: string,
): AgentIntakeUnavailable {
  return { status: "unavailable", code, message, ...(host ? { host } : {}) };
}
