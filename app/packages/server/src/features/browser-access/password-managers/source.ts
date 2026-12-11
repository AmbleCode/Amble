import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ensurePrivateDirectory, writePrivateFileAtomic } from "../../../server/private-files.js";
import {
  PasswordManagerError,
  type LoginCredentials,
  type PasswordManagerErrorCode,
  type PasswordManagerId,
  type PasswordManagerService,
  type PasswordManagerStatus,
} from "./service.js";

const MANAGER_IDS: readonly PasswordManagerId[] = ["1password", "bitwarden"];
const SETTINGS_FILE = "password-managers.json";

const SettingsSchema = z.object({
  version: z.literal(1),
  disabled: z.array(z.enum(["1password", "bitwarden"])).max(2),
});

export interface PasswordManagerEntry extends PasswordManagerStatus {
  enabled: boolean;
}

export interface PasswordManagerFailure {
  code: PasswordManagerErrorCode | "PASSWORD_MANAGER_FAILED";
  message: string;
}

/** The part of a password manager a sign-in request may use. Never returns a credential. */
export interface LoginApproval {
  manager: PasswordManagerId;
  itemName: string;
}

export interface LoginSource {
  /**
   * Asks `approve` about a saved login for `origin` and, on a yes, hands it to `fill`. Returns
   * null when no enabled, unlocked manager has one, and never throws. `filled` is whatever
   * `fill` reported; a declined login is not filled and no other manager is tried.
   */
  fillFor(
    origin: string,
    fill: (credentials: LoginCredentials) => Promise<boolean>,
    approve: (request: LoginApproval) => Promise<boolean>,
  ): Promise<{ manager: PasswordManagerId; filled: boolean } | null>;
}

/**
 * Host-owned password manager access: per-manager opt-out (default on, like a detected tool),
 * unlock and lock, and the login source used by request_login. Owner-only; see README.md.
 */
export class PasswordManagers implements LoginSource {
  private disabled: Set<PasswordManagerId> | null = null;

  constructor(private readonly options: { service: PasswordManagerService; home: string }) {}

  private async disabledSet(): Promise<Set<PasswordManagerId>> {
    this.disabled ??= await loadDisabled(path.join(this.options.home, SETTINGS_FILE));
    return this.disabled;
  }

  async list(): Promise<PasswordManagerEntry[]> {
    const disabled = await this.disabledSet();
    const statuses = await this.options.service.detect();
    return statuses.map((status) =>
      Object.assign({}, status, { enabled: !disabled.has(status.id) }),
    );
  }

  async unlock(id: PasswordManagerId, masterPassword?: string): Promise<void> {
    if ((await this.disabledSet()).has(id)) {
      throw new PasswordManagerError(
        "PASSWORD_MANAGER_NOT_DETECTED",
        "Turn this manager on first.",
      );
    }
    await this.options.service.unlock(id, masterPassword);
  }

  async lock(id?: PasswordManagerId): Promise<void> {
    await this.options.service.lock(id);
  }

  async setEnabled(id: PasswordManagerId, enabled: boolean): Promise<void> {
    const disabled = await this.disabledSet();
    if (enabled) disabled.delete(id);
    else {
      disabled.add(id);
      await this.options.service.lock(id);
    }
    ensurePrivateDirectory(this.options.home);
    await writePrivateFileAtomic(
      path.join(this.options.home, SETTINGS_FILE),
      JSON.stringify({ version: 1, disabled: [...disabled] }),
    );
  }

  async fillFor(
    origin: string,
    fill: (credentials: LoginCredentials) => Promise<boolean>,
    approve: (request: LoginApproval) => Promise<boolean>,
  ): Promise<{ manager: PasswordManagerId; filled: boolean } | null> {
    const disabled = await this.disabledSet();
    for (const id of MANAGER_IDS) {
      if (disabled.has(id)) continue;
      let filled = false;
      try {
        await this.options.service.fillLogin(
          id,
          origin,
          async (credentials) => {
            filled = await fill(credentials);
          },
          (itemName) => approve({ manager: id, itemName }),
        );
      } catch {
        // Locked, missing or unreachable managers fall through to the next source.
        continue;
      }
      return { manager: id, filled };
    }
    return null;
  }
}

async function loadDisabled(file: string): Promise<Set<PasswordManagerId>> {
  try {
    const parsed = SettingsSchema.safeParse(JSON.parse(await readFile(file, "utf8")));
    return new Set(parsed.success ? parsed.data.disabled : []);
  } catch {
    return new Set();
  }
}
