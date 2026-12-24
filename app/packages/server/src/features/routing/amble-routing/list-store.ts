import { createHash } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import {
  AMBLE_ROUTING_DIAGNOSTIC_CODES,
  AmbleRoutingListSchema,
  type AmbleRoutingError,
  type AmbleRoutingList,
} from "@amble/protocol/amble-routing";
import { copyAside, readJsonFileTolerant, writeJsonFileAtomic } from "./json-file.js";

const CURRENT_SCHEMA = 1;
const State = z.object({ schemaVersion: z.literal(CURRENT_SCHEMA), list: AmbleRoutingListSchema });
const VersionOnly = z.object({ schemaVersion: z.number() });

export interface StoredRoutingList extends AmbleRoutingList {
  revision: string;
}

export class RoutingListError extends Error {
  constructor(
    readonly code: (typeof AMBLE_ROUTING_DIAGNOSTIC_CODES)[keyof typeof AMBLE_ROUTING_DIAGNOSTIC_CODES],
    message: string,
  ) {
    super(message);
    this.name = "RoutingListError";
  }
}

/** Reads of a list that was never saved. `returnToTopWhenReset` defaults to true. */
const EMPTY: AmbleRoutingList = { entries: [], returnToTopWhenReset: true };

function canonical(list: AmbleRoutingList): AmbleRoutingList {
  return {
    entries: list.entries.map((entry) => ({
      id: entry.id,
      providerId: entry.providerId,
      ...(entry.modelId ? { modelId: entry.modelId } : {}),
      ...(entry.label?.trim() ? { label: entry.label.trim() } : {}),
      ...(entry.enabled === false ? { enabled: false } : {}),
      ...(entry.separateAccount === true ? { separateAccount: true } : {}),
      ...(entry.defaultModeId ? { defaultModeId: entry.defaultModeId } : {}),
      ...(entry.acceptProviderDefaultMode === true ? { acceptProviderDefaultMode: true } : {}),
    })),
    returnToTopWhenReset: list.returnToTopWhenReset ?? true,
    allowedServices: [...new Set(list.allowedServices ?? [])],
  };
}

function revisionOf(list: AmbleRoutingList): string {
  return createHash("sha256").update(JSON.stringify(list)).digest("hex").slice(0, 16);
}

/**
 * The host-wide ordered list. Holds connection ids only; credentials stay with their owners.
 *
 * Opening never throws: routing is optional and must not keep the daemon from starting. A file
 * that cannot be read as written is copied aside and the list starts empty with a diagnostic; a
 * file written by a newer Amble is left exactly as it is and saves are refused until the app is
 * updated, so a downgrade never destroys it.
 */
export class RoutingListStore {
  private readonly file: string;
  private list: AmbleRoutingList = canonical(EMPTY);
  private problem: AmbleRoutingError | null = null;
  /** Saves are refused (the file on disk must stay as it is). */
  private readOnly = false;

  constructor(options: { home: string; now?: () => number }) {
    this.file = path.join(options.home, "amble-routing-list.json");
    const read = readJsonFileTolerant(this.file);
    if (read.kind === "missing") return;
    if (read.kind === "ok") {
      const version = VersionOnly.safeParse(read.value);
      if (version.success && version.data.schemaVersion > CURRENT_SCHEMA) {
        this.readOnly = true;
        this.problem = {
          code: AMBLE_ROUTING_DIAGNOSTIC_CODES.LIST_NEWER_SCHEMA,
          message:
            "This routing list was saved by a newer version of Amble. It is kept as it is; update Amble on this computer to edit it.",
        };
        return;
      }
      const parsed = State.safeParse(read.value);
      if (parsed.success) {
        this.list = canonical(parsed.data.list);
        return;
      }
    }
    this.quarantine((options.now ?? Date.now)());
  }

  private quarantine(now: number): void {
    const copy = copyAside(this.file, now);
    if (copy === null) {
      // Without a copy the damaged file is the only record, so never write over it.
      this.readOnly = true;
      this.problem = {
        code: AMBLE_ROUTING_DIAGNOSTIC_CODES.LIST_QUARANTINED,
        message:
          "The saved routing list could not be read and could not be backed up, so it was left untouched. Routing starts empty until it is fixed.",
      };
      return;
    }
    this.problem = {
      code: AMBLE_ROUTING_DIAGNOSTIC_CODES.LIST_QUARANTINED,
      message: `The saved routing list could not be read. A copy was kept as ${copy} and routing starts empty.`,
    };
  }

  /** What the UI should show about the stored file, or null when it loaded normally. */
  diagnostic(): AmbleRoutingError | null {
    return this.problem;
  }

  get(): StoredRoutingList {
    return { ...this.list, revision: revisionOf(this.list) };
  }

  /** Replace the whole list. Throws RoutingListError and leaves the saved list untouched. */
  save(input: unknown, expectedRevision?: string): StoredRoutingList {
    if (this.readOnly)
      throw new RoutingListError(
        AMBLE_ROUTING_DIAGNOSTIC_CODES.READ_ONLY,
        this.problem?.message ?? "The routing list is read-only.",
      );
    const parsed = AmbleRoutingListSchema.safeParse(input);
    if (!parsed.success)
      throw new RoutingListError(
        AMBLE_ROUTING_DIAGNOSTIC_CODES.INVALID_LIST,
        "The routing list is not valid.",
      );
    const ids = parsed.data.entries.map((entry) => entry.id);
    if (new Set(ids).size !== ids.length)
      throw new RoutingListError(
        AMBLE_ROUTING_DIAGNOSTIC_CODES.INVALID_LIST,
        "Each routing entry needs its own id.",
      );
    if (expectedRevision !== undefined && expectedRevision !== revisionOf(this.list))
      throw new RoutingListError(
        AMBLE_ROUTING_DIAGNOSTIC_CODES.REVISION_CONFLICT,
        "The routing list changed on this computer. Reload it and try again.",
      );
    const next = canonical(parsed.data);
    try {
      writeJsonFileAtomic(this.file, { schemaVersion: CURRENT_SCHEMA, list: next });
    } catch {
      throw new RoutingListError(
        AMBLE_ROUTING_DIAGNOSTIC_CODES.SAVE_FAILED,
        "The routing list could not be saved. Your previous list is unchanged.",
      );
    }
    this.list = next;
    // The damaged file was copied aside; a successful save replaces it and clears the notice.
    this.problem = null;
    return this.get();
  }
}
