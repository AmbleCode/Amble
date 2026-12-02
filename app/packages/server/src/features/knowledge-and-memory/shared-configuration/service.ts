import { createHash } from "node:crypto";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import {
  containsCredential,
  ImportPatchSchema,
  MAX_CONFIGURATION_BYTES,
  portableFields,
} from "./schema.js";

export interface SharedConfigurationStore {
  get(): MutableDaemonConfig;
  /** The callback runs inside the store's mutation queue, so compare and write are atomic. */
  patch(
    patch: MutableDaemonConfigPatch | ((current: MutableDaemonConfig) => MutableDaemonConfigPatch),
  ): Promise<MutableDaemonConfig>;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return (
      "{" +
      Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`)
        .join(",") +
      "}"
    );
  return JSON.stringify(value) ?? "null";
}

export function profileRevision(config: Pick<MutableDaemonConfig, "agentProfiles">): string {
  return createHash("sha256")
    .update(canonical(config.agentProfiles ?? []))
    .digest("hex");
}

export class SharedConfigurationService {
  constructor(private readonly store: SharedConfigurationStore) {}

  publicConfig(config: MutableDaemonConfig, ownerAllowed: boolean): MutableDaemonConfig {
    const { sharedAgentProfiles: _ignored, ...publicConfig } = config;
    return ownerAllowed
      ? {
          ...publicConfig,
          sharedAgentProfiles: { version: 1, revision: profileRevision(this.store.get()) },
        }
      : publicConfig;
  }

  async applyPatch(input: unknown, ownerAllowed: boolean): Promise<MutableDaemonConfig> {
    // Authorization must precede serialization, schema parsing and access to host data.
    if (!ownerAllowed) throw new Error("SHARED_CONFIGURATION_DENIED");
    let bytes: number;
    try {
      bytes = Buffer.byteLength(JSON.stringify(input), "utf8");
    } catch {
      throw new Error("SHARED_CONFIGURATION_INVALID");
    }
    if (bytes > MAX_CONFIGURATION_BYTES) throw new Error("SHARED_CONFIGURATION_TOO_LARGE");
    const parsed = ImportPatchSchema.safeParse(input);
    if (!parsed.success) throw new Error("SHARED_CONFIGURATION_INVALID");
    const request = parsed.data.sharedAgentProfilesImport;
    if (containsCredential(request.profiles)) throw new Error("SHARED_CONFIGURATION_CREDENTIAL");
    // The store serializes ordinary edits, reloads and imports. Comparing inside its
    // mutation queue leaves no await gap between the revision check and the write.
    return this.store.patch((current) => {
      if (profileRevision(current) !== request.expectedRevision)
        throw new Error("SHARED_CONFIGURATION_CHANGED_REVIEW_AGAIN");
      const byId = new Map((current.agentProfiles ?? []).map((profile) => [profile.id, profile]));
      const profiles = request.profiles.map((profile) => {
        // Preserve advanced LOCAL fields; imported configuration cannot introduce them.
        const retained = Object.assign({}, byId.get(profile.id));
        for (const field of portableFields) delete retained[field];
        return Object.assign(retained, profile);
      });
      return { agentProfiles: profiles };
    });
  }
}
