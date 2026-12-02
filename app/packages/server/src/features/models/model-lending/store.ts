import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { ModelLendingEligibilityPolicy } from "./eligibility.js";
import {
  ModelLendingSettingsSchema,
  type ModelLendingSettings,
} from "@getpaseo/protocol/model-lending";
import {
  createPrivateFileAtomicSync,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";

const storedSchema = z
  .object({
    version: z.literal(1),
    migratedGrant: z.boolean().optional(),
    ...ModelLendingSettingsSchema.shape,
  })
  .strict();

export class ModelLendingStore {
  private readonly file: string;
  private settings: ModelLendingSettings;
  private migratedGrant = false;

  constructor(
    paseoHome: string,
    initialProviders: readonly string[],
    hasDevelopers: boolean,
    private readonly eligibilityPolicy: ModelLendingEligibilityPolicy = () => [],
  ) {
    this.file = path.join(paseoHome, "model-lending.json");
    const blocked = this.blockedProviders();
    const initial: ModelLendingSettings = {
      grant: hasDevelopers
        ? [...new Set(initialProviders)]
            .filter((provider) => !blocked.has(provider))
            .map((provider) => ({ provider }))
        : [],
      limits: {},
    };
    // An absent file is the only migration trigger. Invalid existing grants fail startup.
    try {
      const {
        version: _version,
        migratedGrant,
        ...settings
      } = storedSchema.parse(JSON.parse(readFileSync(this.file, "utf8")));
      this.settings = settings;
      this.migratedGrant = migratedGrant === true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const validated = ModelLendingSettingsSchema.parse(initial);
      if (
        createPrivateFileAtomicSync(
          this.file,
          JSON.stringify({ version: 1, migratedGrant: hasDevelopers, ...validated }),
        )
      ) {
        this.settings = validated;
        this.migratedGrant = hasDevelopers;
      } else {
        const {
          version: _version,
          migratedGrant,
          ...settings
        } = storedSchema.parse(JSON.parse(readFileSync(this.file, "utf8")));
        this.settings = settings;
        this.migratedGrant = migratedGrant === true;
      }
    }
  }

  get(): ModelLendingSettings {
    return structuredClone(this.settings);
  }

  wasMigrated(): boolean {
    return this.migratedGrant;
  }

  eligibility() {
    return this.eligibilityPolicy();
  }

  isEligible(provider: string): boolean {
    return !this.eligibility().some(
      (entry) => entry.provider === provider && entry.allowed === false,
    );
  }

  blockedProviders(): Set<string> {
    return new Set(
      this.eligibility()
        .filter((entry) => entry.allowed === false)
        .map((entry) => entry.provider),
    );
  }

  replace(input: ModelLendingSettings, knownDeveloperIds: readonly string[]): ModelLendingSettings {
    const next = ModelLendingSettingsSchema.parse(input);
    const blocked = this.blockedProviders();
    if (next.grant.some((entry) => blocked.has(entry.provider)))
      throw new Error("REMOTE_MODEL_DENIED");
    const known = new Set(knownDeveloperIds);
    for (const principalId of Object.keys(next.limits)) {
      if (!known.has(principalId)) throw new Error(`Unknown developer principal: ${principalId}`);
    }
    writePrivateFileAtomicSync(
      this.file,
      JSON.stringify({ version: 1, migratedGrant: false, ...next }),
    );
    this.settings = next;
    this.migratedGrant = false;
    return this.get();
  }

  removePrincipal(principalId: string): void {
    if (!(principalId in this.settings.limits)) return;
    const next = this.get();
    delete next.limits[principalId];
    writePrivateFileAtomicSync(
      this.file,
      JSON.stringify({ version: 1, migratedGrant: this.migratedGrant, ...next }),
    );
    this.settings = next;
  }
}
