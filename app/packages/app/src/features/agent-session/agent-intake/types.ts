/**
 * Neutral contracts for turning a linked issue, change request or team message
 * into an ordinary agent task.
 *
 * The intake carries only a source reference and a bounded summary. It never
 * carries credentials, and the task it creates is an ordinary agent task with
 * no elevated grant.
 */

export type AgentIntakeReferenceKind = "issue" | "change_request";

/** A resolved reference to an issue or change request on a git forge. */
export interface AgentIntakeReference {
  readonly kind: AgentIntakeReferenceKind;
  /** Registered forge id, e.g. "github" or "gitlab". */
  readonly forge: string;
  /** Remote host the reference belongs to, e.g. "github.com". */
  readonly host: string;
  /** Full project path, e.g. "owner/repo" or a nested GitLab namespace. */
  readonly projectPath: string;
  readonly number: number;
  /** The pasted/derived web URL, carried verbatim as the source reference. */
  readonly url: string;
}

/**
 * Where an intake request came from. A forge reference is resolved through the
 * existing forge providers; a message is seeded from its own text (a team
 * message may still carry a forge link, which becomes a forge source instead).
 */
export type AgentIntakeSource =
  | { readonly kind: "forge"; readonly reference: AgentIntakeReference; readonly text: string }
  | { readonly kind: "message"; readonly text: string; readonly label: string | null };

export type AgentIntakeUnavailableCode =
  | "unsupported_provider"
  | "foreign_repository"
  | "no_remote"
  | "invalid_source"
  | "unauthenticated"
  | "cli_missing"
  | "not_found"
  | "unreachable"
  | "create_failed";

/** A typed, non-throwing denial. Missing/unreachable forges say so explicitly. */
export interface AgentIntakeUnavailable {
  readonly status: "unavailable";
  readonly code: AgentIntakeUnavailableCode;
  /** Bounded user-facing explanation. Never contains credentials or file paths. */
  readonly message: string;
  /** Host the denial concerns, when one is known. */
  readonly host?: string;
}

export type AgentIntakeSourceParse =
  | { readonly status: "ok"; readonly source: AgentIntakeSource }
  | AgentIntakeUnavailable;

/** A bounded copy of the forge item's own summary. */
export interface AgentIntakeSummary {
  readonly title: string;
  readonly state: string | null;
  readonly labels: readonly string[];
  readonly url: string;
  /** Body text after bounding. Null when the source reported no body. */
  readonly body: string | null;
}

/** The prompt seed handed to the existing agent-creation path. */
export interface AgentIntakeSeed {
  readonly title: string;
  readonly prompt: string;
  readonly reference: AgentIntakeReference | null;
}

export interface AgentIntakeResolved {
  readonly status: "resolved";
  readonly source: AgentIntakeSource;
  readonly reference: AgentIntakeReference | null;
  readonly summary: AgentIntakeSummary | null;
  readonly seed: AgentIntakeSeed;
}

export type AgentIntakeResolution = AgentIntakeResolved | AgentIntakeUnavailable;
