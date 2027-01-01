// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AsyncStorageCreateAgentPreferenceStorage } from "./storage";
import {
  DEFAULT_FORM_PREFERENCES,
  parseFormPreferences,
  type FormPreferences,
} from "./preferences";
import type { CreateAgentPreferenceStorage } from "./storage";

export type FormPreferenceUpdate =
  | Partial<FormPreferences>
  | ((current: FormPreferences) => FormPreferences);

interface PendingUpdate {
  update: FormPreferenceUpdate;
  resolve: (preferences: FormPreferences) => void;
  reject: (error: unknown) => void;
}

export class CreateAgentPreferencesService {
  private preferences: FormPreferences = DEFAULT_FORM_PREFERENCES;
  private isLoaded = false;
  private loadPromise: Promise<FormPreferences> | null = null;
  private pendingUpdates: PendingUpdate[] = [];
  private writing = false;

  constructor(
    private readonly storage: CreateAgentPreferenceStorage,
    private readonly timeoutMs = 2000,
  ) {}

  private async bounded<T>(operation: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("LYRE_PREFERENCES_STORAGE_TIMEOUT")),
            this.timeoutMs,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  async load(): Promise<FormPreferences> {
    if (this.isLoaded) {
      return this.preferences;
    }
    if (!this.loadPromise) {
      this.loadPromise = this.bounded(Promise.resolve().then(() => this.storage.read()))
        .then((stored) => {
          this.preferences = parseFormPreferences(stored);
          this.isLoaded = true;
          return this.preferences;
        })
        .catch((error: unknown) => {
          this.loadPromise = null;
          throw error;
        });
    }
    return this.loadPromise;
  }

  async update(update: FormPreferenceUpdate): Promise<FormPreferences> {
    const operation = new Promise<FormPreferences>((resolve, reject) => {
      this.pendingUpdates.push({ update, resolve, reject });
    });
    void this.flushUpdates();
    // Bound the caller's wait, while the actual writer keeps its ordering. A
    // late write must finish before the coalesced latest selection is persisted.
    return this.bounded(operation);
  }

  /** A full browser store should not block starting a chat. The next update writes again. */
  private async writeUnlessFull(preferences: FormPreferences): Promise<void> {
    try {
      await this.storage.write(preferences);
    } catch (error) {
      if (!(error instanceof Error && error.name === "QuotaExceededError")) throw error;
    }
  }

  private async flushUpdates(): Promise<void> {
    if (this.writing) return;
    this.writing = true;
    try {
      while (this.pendingUpdates.length > 0) {
        const batch = this.pendingUpdates;
        this.pendingUpdates = [];
        try {
          let next = await this.load();
          for (const { update } of batch) {
            next = parseFormPreferences(
              typeof update === "function" ? update(next) : { ...next, ...update },
            );
          }
          await this.writeUnlessFull(next);
          this.preferences = next;
          this.isLoaded = true;
          for (const item of batch) item.resolve(next);
        } catch (error) {
          for (const item of batch) item.reject(error);
        }
      }
    } finally {
      this.writing = false;
    }
  }
}

export const createAgentPreferencesService = new CreateAgentPreferencesService(
  new AsyncStorageCreateAgentPreferenceStorage(),
);
