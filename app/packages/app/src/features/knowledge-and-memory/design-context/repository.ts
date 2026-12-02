import AsyncStorage from "@/storage/legacy-key-storage";
import { DesignReferencesSchema, type DesignReference } from "./reference";

export interface DesignContextRepository {
  load(scope: string): Promise<DesignReference[]>;
  save(scope: string, references: readonly DesignReference[]): Promise<void>;
}
export interface DesignContextBacking {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
}

/** Local metadata uses the existing device storage; no account sync or attachment bytes. */
export function createDesignContextRepository(
  backing: DesignContextBacking,
): DesignContextRepository {
  return {
    async load(scope) {
      const raw = await backing.getItem(scope);
      if (raw === null) return [];
      if (raw.length > 180_000) throw new Error("DESIGN_CONTEXT_INVALID_STORAGE");
      const parsed = DesignReferencesSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) throw new Error("DESIGN_CONTEXT_INVALID_STORAGE");
      return parsed.data;
    },
    async save(scope, references) {
      const parsed = DesignReferencesSchema.parse(references);
      const serialized = JSON.stringify(parsed);
      if (serialized.length > 180_000) throw new Error("DESIGN_CONTEXT_STORAGE_TOO_LARGE");
      await backing.setItem(scope, serialized);
    },
  };
}

export const designContextRepository = createDesignContextRepository(AsyncStorage);
