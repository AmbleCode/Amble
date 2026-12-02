import type {
  ConnectorAccountSummary,
  ConnectorDefinition,
  ConnectorRiskKind,
  ConnectorRow,
} from "@getpaseo/protocol/connectors";
import { connectorsResources } from "@/i18n/resources/connectors";

export type ConnectorStatusTone = "success" | "warning" | "error" | "muted";

export interface ConnectorStatus {
  key: string;
  tone: ConnectorStatusTone;
}

const DEFAULTS = connectorsResources.en;
const fields = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]);

/** Copy lives in the feature resource; the English string is the fallback for older catalogs. */
export function connectorText(
  translate: (key: string, values?: Record<string, unknown>) => string,
  key: string,
  values?: Record<string, unknown>,
): string {
  return translate(`connectors.${key}`, {
    defaultValue: DEFAULTS[key as keyof typeof DEFAULTS],
    ...values,
  });
}

/** True when the English fallback for a key exists; used by tests and diagnostics. */
export function hasConnectorCopy(key: string): boolean {
  return key in DEFAULTS;
}

export function connectorStatus(account: ConnectorAccountSummary): ConnectorStatus {
  switch (account.state) {
    case "connected":
      return account.verified
        ? { key: "state_connected", tone: "success" }
        : { key: "state_unverified", tone: "warning" };
    case "pending":
      return { key: "state_pending", tone: "warning" };
    case "needs-sign-in":
      return { key: "state_needs-sign-in", tone: "warning" };
    case "failed":
      return { key: "state_failed", tone: "error" };
    case "not-connected":
      return { key: "state_not-connected", tone: "muted" };
  }
}

function normalize(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase();
}

/** Every token must appear in the app's public text fields. */
export function filterConnectorRows(rows: readonly ConnectorRow[], query: string): ConnectorRow[] {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [...rows];
  return rows.filter((row) => {
    const text = normalize(
      [
        row.definition.name,
        row.definition.category,
        row.definition.description,
        ...row.definition.kindHints,
        row.definition.availability,
      ].join(" "),
    );
    return tokens.every((token) => text.includes(token));
  });
}

/** The vendor host only. The full endpoint is never shown as a copyable address. */
export function connectorHost(definition: ConnectorDefinition): string {
  const raw =
    definition.endpoint.kind === "mcp" ? definition.endpoint.url : definition.endpoint.baseUrl;
  try {
    return new URL(raw).hostname;
  } catch {
    return "";
  }
}

export function connectorKeyHintHost(definition: ConnectorDefinition): string {
  if (!definition.apiKey) return "";
  try {
    return new URL(definition.apiKey.hintUrl).hostname;
  } catch {
    return "";
  }
}

export interface ConnectorRequirement {
  key: string;
  values?: Record<string, unknown>;
}

/**
 * What the vendor actually requires, from the catalogue entry. A missing requirement is not
 * inferred: an entry with none simply has none.
 */
export function connectorRequirements(definition: ConnectorDefinition): ConnectorRequirement[] {
  const requirements: ConnectorRequirement[] = [];
  if (definition.availability === "preview")
    requirements.push({ key: "preview", values: { name: definition.name } });
  if (definition.availability === "requires-app-registration")
    requirements.push({ key: "appRegistration", values: { name: definition.name } });
  if (definition.requiresOwnOAuthClient) requirements.push({ key: "ownOAuth" });
  const hintHost = connectorKeyHintHost(definition);
  if (definition.apiKey && hintHost)
    requirements.push({ key: "keyAt", values: { host: hintHost } });
  return requirements;
}

export function riskTextKey(kind: ConnectorRiskKind): string {
  return `risk_${kind}`;
}

/**
 * A diagnostic is always shown with its stable code. Known codes also get a sentence; an
 * unknown code keeps its code alone rather than inventing a cause.
 */
export function connectorErrorText(
  translate: (key: string, values?: Record<string, unknown>) => string,
  code: string | undefined,
): string {
  if (!code) return "";
  const specific = `errors_${code}`;
  if (hasConnectorCopy(specific)) return connectorText(translate, specific);
  return connectorText(translate, "errorWithCode", { code });
}

export type ConnectorsLoadState =
  | { status: "loading" }
  | { status: "error"; code: string }
  | {
      status: "ready";
      rows: ConnectorRow[];
      diagnostic?: string;
    };

export function replaceConnectorRow(
  rows: readonly ConnectorRow[],
  account: ConnectorAccountSummary,
): ConnectorRow[] {
  return rows.map((row) => (row.definition.id === account.connectorId ? { ...row, account } : row));
}

/** Fields used by tests to ensure every placeholder a translation uses is supplied. */
export function translationFields(text: string): string[] {
  return fields(text);
}
