import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "@getpaseo/protocol/agent-types";

/** Same key the host sets in server/src/features/safety/secure-key-entry/service.ts. */
const SECURE_KEYS_METADATA_KEY = "ambleSecureKeys";

export interface SecureKeyField {
  name: string;
  description: string | null;
}

export interface SecureKeysPrompt {
  path: string;
  /** Git would commit this file as things are. */
  gitTracks: boolean;
  fields: SecureKeyField[];
}

export function parseSecureKeysPrompt(request: AgentPermissionRequest): SecureKeysPrompt | null {
  const meta = request.metadata?.[SECURE_KEYS_METADATA_KEY];
  if (typeof meta !== "object" || meta === null) return null;
  const record = meta as Record<string, unknown>;
  if (typeof record.path !== "string" || !Array.isArray(record.fields)) return null;
  if (!request.actions?.some((action) => action.id === "submit")) return null;
  const fields: SecureKeyField[] = [];
  for (const raw of record.fields as unknown[]) {
    if (typeof raw !== "object" || raw === null) return null;
    const field = raw as Record<string, unknown>;
    if (typeof field.name !== "string" || !field.name) return null;
    fields.push({
      name: field.name,
      description: typeof field.description === "string" ? field.description : null,
    });
  }
  if (fields.length === 0) return null;
  return { path: record.path, gitTracks: record.gitTracks === true, fields };
}

/** Null until every field holds a value the host will take. */
export function buildSecureKeysSubmit(
  prompt: SecureKeysPrompt,
  typed: ReadonlyMap<string, string>,
): AgentPermissionResponse | null {
  const values: Record<string, string> = {};
  for (const { name } of prompt.fields) {
    const value = typed.get(name) ?? "";
    if (!value || ["\r", "\n", "\0"].some((character) => value.includes(character))) return null;
    values[name] = value;
  }
  return { behavior: "allow", selectedActionId: "submit", updatedInput: { values } };
}
