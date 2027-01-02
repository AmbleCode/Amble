// Persisted identities, deterministic partitions, and allowlist.
// Amble owns authorization, lifecycle, persistence and import transactions.
// Copyright (c) 2026 Lovecast Inc. MIT; full notice in legal/licenses/orca-6ed5a93-MIT.txt.
import { randomUUID } from "node:crypto";
import { PASEO_BROWSER_PROFILE_PARTITION } from "../../browser-partition.js";
import { BROWSER_PROFILE_COLORS, type BrowserProfileColor } from "../../browser-profile.js";
import {
  BrowserProfilesError,
  profileError,
  type BrowserIdentity,
  type CookieImportReview,
  type CookieOmission,
} from "./contracts.js";
import {
  parseCookieFile,
  hasControlCharacters,
  replaceCookieDomains,
  normalizeCookieDomain,
  type CookiePlan,
  type CookieStore,
} from "./cookies.js";

export interface ProfileSession {
  cookies: CookieStore;
  clearStorageData(): Promise<void>;
  clearCache(): Promise<void>;
  clearAuthCache(): Promise<void>;
}

export interface SavedIdentity {
  id: string;
  name: string;
  color?: BrowserProfileColor;
}
interface ProfileRecord {
  id: string;
  name: string;
  color: BrowserProfileColor | null;
}
export interface ProfilesMetadata {
  version: 1;
  profiles: SavedIdentity[];
}
export interface ProfilesStore {
  load(): Promise<unknown>;
  save(metadata: ProfilesMetadata): Promise<void>;
}

export interface BrowserProfilesDependencies {
  store: ProfilesStore;
  fromPartition(partition: string): ProfileSession;
  /** Must enumerate all live WebContents, including parked guests and popup windows. */
  activeGuests(partition: string): number;
  /** Install the SAME website permission, navigation, download and keyboard policies as Default. */
  initializePartition(partition: string): Promise<void>;
  /**
   * Called with the catalogued ids after the catalog validated and before any partition is
   * initialized. Never called when the catalog is missing or invalid.
   */
  removeOrphanPartitions?(catalogIds: ReadonlySet<string>): Promise<void>;
  /**
   * Whether Chromium already has a partition directory with this name (without the "persist:"
   * prefix). Lets a profile that saved its logins under the pre-rename partition keep them.
   */
  partitionDirectoryExists?(name: string): boolean;
  /** The partitions a profile has for tabs routed through other computers. */
  routedPartitions?(id: string): Promise<string[]>;
  /** Stops routing a removed profile through other computers. */
  releaseRouted?(id: string): void;
  now?: () => number;
  newId?: () => string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAX_PROFILES = 50;
const MAX_REVIEWS = 8;
const REVIEW_LIFETIME = 5 * 60 * 1000;

function isProfileColor(value: unknown): value is BrowserProfileColor {
  return typeof value === "string" && (BROWSER_PROFILE_COLORS as readonly string[]).includes(value);
}

function parseProfileColor(value: unknown): BrowserProfileColor {
  if (isProfileColor(value)) return value;
  return profileError("BROWSER_PROFILE_COLOR_INVALID", "Choose a valid profile color.");
}

function storedProfileColor(value: unknown): BrowserProfileColor | null {
  if (value === undefined) return null;
  if (isProfileColor(value)) return value;
  return profileError(
    "BROWSER_PROFILE_STORAGE_INVALID",
    "Browser profiles could not be loaded. Restore the profile catalog before creating profiles.",
  );
}

function nextBrowserProfileColor(profiles: Iterable<ProfileRecord>): BrowserProfileColor {
  const used = new Set<BrowserProfileColor>();
  let namedCount = 0;
  for (const profile of profiles) {
    if (profile.id !== "default") namedCount++;
    if (profile.color !== null) used.add(profile.color);
  }
  for (const color of BROWSER_PROFILE_COLORS) {
    if (!used.has(color)) return color;
  }
  return BROWSER_PROFILE_COLORS[namedCount % BROWSER_PROFILE_COLORS.length]!;
}

function emptyProfileCatalog(): Map<string, ProfileRecord> {
  return new Map([["default", { id: "default", name: "Default", color: null }]]);
}

function readSavedCatalog(saved: unknown): {
  loaded: boolean;
  profiles: Map<string, ProfileRecord>;
} {
  if (saved === null || saved === undefined) {
    return { loaded: false, profiles: emptyProfileCatalog() };
  }
  if (
    typeof saved !== "object" ||
    !("version" in saved) ||
    saved.version !== 1 ||
    !("profiles" in saved) ||
    !Array.isArray(saved.profiles) ||
    saved.profiles.length > MAX_PROFILES
  ) {
    return profileError(
      "BROWSER_PROFILE_STORAGE_INVALID",
      "Browser profiles could not be loaded. Restore the profile catalog before creating profiles.",
    );
  }
  const profiles = emptyProfileCatalog();
  for (const item of saved.profiles) {
    if (typeof item !== "object" || item === null || !UUID.test(item.id) || profiles.has(item.id)) {
      return profileError(
        "BROWSER_PROFILE_STORAGE_INVALID",
        "Browser profiles could not be loaded. Restore the profile catalog before creating profiles.",
      );
    }
    profiles.set(item.id, {
      id: item.id,
      name: validName(item.name),
      color: storedProfileColor((item as { color?: unknown }).color),
    });
  }
  // Older catalogs predate profile colours. Assign the first unused identity colour.
  for (const profile of profiles.values()) {
    if (profile.id !== "default" && profile.color === null) {
      profile.color = nextBrowserProfileColor(profiles.values());
    }
  }
  return { loaded: true, profiles };
}

function validName(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > 64 ||
    hasControlCharacters(value)
  ) {
    return profileError("BROWSER_PROFILE_NAME_INVALID", "Use a profile name of 1–64 characters.");
  }
  return value.trim();
}

/**
 * COMPAT(lyreStorageKeys): added 2026-11-21, remove after 2027-05-16. Named profiles kept their saved
 * logins in `lyre-browser-profile-<id>` before the rename; v0.2.0 uses `amble-browser-profile-<id>`. An
 * existing pre-rename partition directory keeps being used so those logins are not orphaned; every
 * other profile (including each new one) uses the current name that v0.2.0 reads.
 */
function partitionForId(id: string, directoryExists?: (name: string) => boolean): string {
  if (id === "default") return PASEO_BROWSER_PROFILE_PARTITION;
  const legacy = `lyre-browser-profile-${id}`;
  const usePreRename = !!directoryExists && directoryExists(legacy);
  return `persist:${usePreRename ? legacy : `amble-browser-profile-${id}`}`;
}

export class BrowserProfilesManager {
  private profiles = emptyProfileCatalog();
  private blocked = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();
  private reviews = new Map<
    string,
    { owner: number; review: CookieImportReview; plan: CookiePlan }
  >();
  private disposed = false;
  private readonly now: () => number;
  private readonly newId: () => string;

  private readonly partitions = new Map<string, string>();
  /** Resolved once per profile so its partition cannot change while the app runs. */
  private partitionFor(id: string): string {
    let partition = this.partitions.get(id);
    if (partition === undefined) {
      partition = partitionForId(id, this.deps.partitionDirectoryExists);
      this.partitions.set(id, partition);
    }
    return partition;
  }

  private constructor(private readonly deps: BrowserProfilesDependencies) {
    this.now = deps.now ?? Date.now;
    this.newId = deps.newId ?? randomUUID;
  }

  static async open(deps: BrowserProfilesDependencies): Promise<BrowserProfilesManager> {
    const manager = new BrowserProfilesManager(deps);
    const catalog = readSavedCatalog(await deps.store.load());
    manager.profiles = catalog.profiles;
    if (catalog.loaded)
      await deps.removeOrphanPartitions?.(new Set(manager.profiles.keys())).catch(() => {});
    for (const profile of manager.profiles.values())
      await deps.initializePartition(manager.partitionFor(profile.id));
    return manager;
  }

  getProfile(id: string): BrowserIdentity {
    this.assertLive();
    const profile = this.profiles.get(id);
    if (!profile || this.blocked.has(id))
      return profileError(
        "BROWSER_PROFILE_UNAVAILABLE",
        "This browser profile is unavailable. Refresh the list.",
      );
    const partition = this.partitionFor(id);
    return { ...profile, partition, activeTabs: this.deps.activeGuests(partition) };
  }

  /** Unknown and private-preview partitions NEVER fall back to Default. */
  profileForPartition(partition: string): BrowserIdentity | null {
    const profile = [...this.profiles.values()].find(
      (item) => this.partitionFor(item.id) === partition && !this.blocked.has(item.id),
    );
    return profile && !this.disposed ? this.getProfile(profile.id) : null;
  }

  isAllowedPartition(partition: string): boolean {
    return this.profileForPartition(partition) !== null;
  }

  list(): BrowserIdentity[] {
    return [...this.profiles.keys()]
      .filter((id) => !this.blocked.has(id))
      .map((id) => this.getProfile(id));
  }

  private async save(
    profiles: Map<string, ProfileRecord>,
    authorize: () => void = () => {},
  ): Promise<void> {
    authorize();
    try {
      await this.deps.store.save({
        version: 1,
        profiles: [...profiles.values()]
          .filter((item) => item.id !== "default")
          .map((item) =>
            item.color
              ? { id: item.id, name: item.name, color: item.color }
              : { id: item.id, name: item.name },
          ),
      });
    } catch {
      return profileError(
        "BROWSER_PROFILE_STORAGE_FAILED",
        "Browser profiles could not be saved. Try again.",
      );
    }
    this.assertLive();
    this.profiles = profiles;
  }

  private assertLive(): void {
    if (this.disposed)
      return profileError("BROWSER_PROFILE_UNAVAILABLE", "Browser profiles are unavailable.");
  }

  private serial<T>(
    operation: (assertCurrent: () => void) => Promise<T>,
    authorize: () => void = () => {},
  ): Promise<T> {
    const assertCurrent = () => {
      this.assertLive();
      authorize();
    };
    const pending = this.queue.then(async () => {
      assertCurrent();
      const result = await operation(assertCurrent);
      assertCurrent();
      return result;
    });
    this.queue = pending.catch(() => {});
    return pending;
  }

  private requireInactive(profile: BrowserIdentity): void {
    if (this.deps.activeGuests(profile.partition) > 0)
      return profileError(
        "BROWSER_PROFILE_IN_USE",
        "Close all tabs and popup windows using this profile, then try again.",
      );
  }

  private async createInternal(
    name: string,
    color: BrowserProfileColor | undefined,
    plan: CookiePlan | undefined,
    authorize: () => void,
  ): Promise<BrowserIdentity> {
    authorize();
    const normalizedName = validName(name);
    const chosenColor =
      color === undefined
        ? nextBrowserProfileColor(this.profiles.values())
        : parseProfileColor(color);
    if (
      [...this.profiles.values()].some(
        (item) => item.name.toLowerCase() === normalizedName.toLowerCase(),
      )
    ) {
      return profileError(
        "BROWSER_PROFILE_NAME_EXISTS",
        "A browser profile already uses this name.",
      );
    }
    if (this.profiles.size > MAX_PROFILES)
      return profileError(
        "BROWSER_PROFILE_LIMIT",
        "Remove an unused profile before creating another.",
      );
    const id = this.newId();
    if (!UUID.test(id) || this.profiles.has(id))
      return profileError(
        "BROWSER_PROFILE_CREATE_FAILED",
        "A browser profile could not be created. Try again.",
      );
    const partition = this.partitionFor(id);
    await this.deps.initializePartition(partition);
    try {
      authorize();
      if (plan?.cookies.length)
        await replaceCookieDomains(
          this.deps.fromPartition(partition).cookies,
          plan,
          [...new Set(plan.cookies.map((cookie) => normalizeCookieDomain(cookie.domain)!))],
          authorize,
        );
      await this.save(
        new Map([...this.profiles, [id, { id, name: normalizedName, color: chosenColor }]]),
        authorize,
      );
    } catch (error) {
      // Never publish a failed candidate, and never reuse its random partition.
      await this.deps
        .fromPartition(partition)
        .clearStorageData()
        .catch(() => {});
      throw error;
    }
    return this.getProfile(id);
  }

  create(
    name: string,
    colorOrAuthorize?: BrowserProfileColor | (() => void),
    authorize?: () => void,
  ): Promise<BrowserIdentity> {
    const color = typeof colorOrAuthorize === "function" ? undefined : colorOrAuthorize;
    const gate =
      typeof colorOrAuthorize === "function" ? colorOrAuthorize : (authorize ?? (() => {}));
    return this.serial(
      (assertCurrent) => this.createInternal(name, color, undefined, assertCurrent),
      gate,
    );
  }

  rename(
    id: string,
    name: string,
    colorOrAuthorize?: BrowserProfileColor | (() => void),
    authorize?: () => void,
  ): Promise<BrowserIdentity> {
    const color = typeof colorOrAuthorize === "function" ? undefined : colorOrAuthorize;
    const gate =
      typeof colorOrAuthorize === "function" ? colorOrAuthorize : (authorize ?? (() => {}));
    return this.serial(async (assertCurrent) => {
      const existing = this.getProfile(id);
      if (id === "default")
        return profileError(
          "BROWSER_PROFILE_DEFAULT",
          "The Default profile is retained for existing sign-ins.",
        );
      const normalized = validName(name);
      if (
        [...this.profiles.values()].some(
          (item) => item.id !== id && item.name.toLowerCase() === normalized.toLowerCase(),
        )
      )
        return profileError(
          "BROWSER_PROFILE_NAME_EXISTS",
          "A browser profile already uses this name.",
        );
      const updatedColor =
        color === undefined
          ? (existing.color ?? nextBrowserProfileColor(this.profiles.values()))
          : parseProfileColor(color);
      await this.save(
        new Map([...this.profiles, [id, { id, name: normalized, color: updatedColor }]]),
        assertCurrent,
      );
      return this.getProfile(id);
    }, gate);
  }

  clone(
    id: string,
    name: string,
    authorize: () => void = () => {},
  ): Promise<{ profile: BrowserIdentity; omissions: CookieOmission[] }> {
    return this.serial(async (assertCurrent) => {
      const source = this.getProfile(id);
      this.requireInactive(source);
      this.blocked.add(id);
      try {
        const cookies = await this.deps.fromPartition(source.partition).cookies.get({});
        assertCurrent();
        const plan = cookies.length
          ? parseCookieFile(JSON.stringify(cookies), this.now())
          : { cookies: [], omissions: [] };
        const profile = await this.createInternal(name, undefined, plan, assertCurrent);
        return {
          profile,
          omissions: [
            {
              reason:
                "Local storage, IndexedDB, service workers, cache and site permissions are not copied.",
              count: 1,
            },
            ...plan.omissions,
          ],
        };
      } finally {
        this.blocked.delete(id);
      }
    }, authorize);
  }

  private async clearSession(partition: string, assertCurrent: () => void): Promise<void> {
    const session = this.deps.fromPartition(partition);
    assertCurrent();
    await session.clearStorageData();
    assertCurrent();
    await session.clearCache();
    assertCurrent();
    await session.clearAuthCache();
  }

  /** Signs a named profile out of every site and keeps the profile. Default has its own control. */
  clearData(id: string, authorize: () => void = () => {}): Promise<void> {
    return this.serial(async (assertCurrent) => {
      const profile = this.getProfile(id);
      if (id === "default")
        return profileError(
          "BROWSER_PROFILE_DEFAULT",
          "Use Clear under Browser data for the Default profile.",
        );
      this.requireInactive(profile);
      this.blocked.add(id);
      try {
        const routed = (await this.deps.routedPartitions?.(id)) ?? [];
        assertCurrent();
        for (const partition of routed) this.requireInactive({ ...profile, partition });
        for (const partition of [profile.partition, ...routed])
          await this.clearSession(partition, assertCurrent);
        for (const [token, value] of this.reviews)
          if (value.review.profileId === id) this.reviews.delete(token);
      } catch {
        return profileError(
          "BROWSER_PROFILE_CLEAR_FAILED",
          "Clearing did not finish. Some site data may remain; try again.",
        );
      } finally {
        this.blocked.delete(id);
      }
    }, authorize);
  }

  delete(id: string, authorize: () => void = () => {}): Promise<void> {
    return this.serial(async (assertCurrent) => {
      const profile = this.getProfile(id);
      if (id === "default")
        return profileError(
          "BROWSER_PROFILE_DEFAULT",
          "The Default profile is retained for existing sign-ins.",
        );
      this.requireInactive(profile);
      this.blocked.add(id);
      try {
        const routed = (await this.deps.routedPartitions?.(id)) ?? [];
        assertCurrent();
        for (const partition of routed) this.requireInactive({ ...profile, partition });
        this.deps.releaseRouted?.(id);
        for (const partition of [profile.partition, ...routed])
          await this.clearSession(partition, assertCurrent);
        const next = new Map(this.profiles);
        next.delete(id);
        await this.save(next, assertCurrent);
        for (const [token, value] of this.reviews)
          if (value.review.profileId === id) this.reviews.delete(token);
      } catch (error) {
        if (error instanceof BrowserProfilesError && error.code === "BROWSER_PROFILE_IN_USE")
          throw error;
        return profileError(
          "BROWSER_PROFILE_DELETE_FAILED",
          "Profile removal did not finish. Some site data may have been cleared; retry removal.",
        );
      } finally {
        this.blocked.delete(id);
      }
    }, authorize);
  }

  reviewImport(owner: number, profileId: string, text: string): CookieImportReview {
    this.getProfile(profileId);
    for (const [token, value] of this.reviews)
      if (value.review.expiresAt <= this.now()) this.reviews.delete(token);
    if (this.reviews.size >= MAX_REVIEWS) this.reviews.delete(this.reviews.keys().next().value!);
    const plan = parseCookieFile(text, this.now());
    const domains = new Map<string, number>();
    for (const cookie of plan.cookies) {
      const domain = normalizeCookieDomain(cookie.domain)!;
      domains.set(domain, (domains.get(domain) ?? 0) + 1);
    }
    const review: CookieImportReview = {
      token: randomUUID(),
      profileId,
      domains: [...domains]
        .map(([domain, count]) => ({ domain, count }))
        .sort((a, b) => a.domain.localeCompare(b.domain)),
      omissions: plan.omissions,
      expiresAt: this.now() + REVIEW_LIFETIME,
    };
    this.reviews.set(review.token, { owner, review, plan });
    return review;
  }

  applyImport(
    owner: number,
    token: string,
    domains: string[],
    authorize: () => void = () => {},
  ): Promise<number> {
    return this.serial(async (assertCurrent) => {
      const pending = this.reviews.get(token);
      if (!pending || pending.owner !== owner || pending.review.expiresAt <= this.now())
        return profileError(
          "BROWSER_PROFILE_REVIEW_STALE",
          "Review the cookie file again before importing.",
        );
      const profile = this.getProfile(pending.review.profileId);
      this.requireInactive(profile);
      if (
        pending.plan.cookies.some(
          (cookie) =>
            domains.includes(normalizeCookieDomain(cookie.domain)!) &&
            cookie.expirationDate !== undefined &&
            cookie.expirationDate <= this.now() / 1000,
        )
      ) {
        this.reviews.delete(token);
        return profileError(
          "BROWSER_PROFILE_REVIEW_STALE",
          "Some reviewed cookies expired. Review the cookie file again before importing.",
        );
      }
      this.reviews.delete(token);
      this.blocked.add(profile.id);
      try {
        return await replaceCookieDomains(
          this.deps.fromPartition(profile.partition).cookies,
          pending.plan,
          domains,
          assertCurrent,
        );
      } finally {
        this.blocked.delete(profile.id);
      }
    }, authorize);
  }

  forgetCaller(owner: number): void {
    for (const [token, value] of this.reviews)
      if (value.owner === owner) this.reviews.delete(token);
  }

  dispose(): void {
    this.disposed = true;
    this.reviews.clear();
  }

  /** Existing native calls may settle or compensate; no subsequent step gains admission. */
  whenIdle(): Promise<void> {
    return this.queue.then(() => undefined);
  }
}
