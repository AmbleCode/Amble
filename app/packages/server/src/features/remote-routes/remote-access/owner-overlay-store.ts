import { readFileSync } from "node:fs";
import path from "node:path";
import {
  OwnerOverlayAdapterChoiceSchema,
  type OwnerOverlayAdapterChoice,
} from "@getpaseo/protocol/owner-overlay";
import { z } from "zod";
import { writeJsonFileAtomic } from "../../../server/atomic-file.js";

const FILE = "owner-overlay-adapter.json";
const Record = z.object({ adapter: OwnerOverlayAdapterChoiceSchema.nullable() });

export interface OwnerOverlayStore {
  /** `null` is automatic detection. Throws when a saved choice cannot be read. */
  read(): OwnerOverlayAdapterChoice | null;
  write(adapter: OwnerOverlayAdapterChoice | null): Promise<void>;
}

/**
 * The Owner's chosen VPN adapter (ADR-0323), kept beside the host config rather than inside it:
 * the config's feature blocks are strict, and an earlier release must still read its own config.
 * Consent (on/off) stays in `features.ownerOverlay.enabled`; this file never enables anything.
 */
export function createOwnerOverlayStore(paseoHome: string): OwnerOverlayStore {
  const file = path.join(paseoHome, FILE);
  return {
    read() {
      let raw: string;
      try {
        raw = readFileSync(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      }
      return Record.parse(JSON.parse(raw)).adapter;
    },
    async write(adapter) {
      await writeJsonFileAtomic(file, { adapter });
    },
  };
}
