import { isNewerVersion } from "../../app-update-version.js";

/** The only feed shape Amble accepts: a public GitHub release feed. */
export interface UpdateFeed {
  readonly provider: "github";
  readonly owner: string;
  readonly repo: string;
  readonly private: false;
  readonly releaseType: "release";
}

function githubFeed(repo: string): UpdateFeed {
  return Object.freeze({
    provider: "github",
    owner: "AmbleCode",
    repo,
    private: false,
    releaseType: "release",
  });
}

/**
 * Checked in this order (ADR-0407). The source-available repository is first. `amble-releases` is the
 * only feed 0.2.3 and older read, so every release is published to both until the dated retirement.
 */
export const AMBLE_UPDATE_FEEDS: readonly UpdateFeed[] = Object.freeze([
  githubFeed("Amble"),
  // COMPAT(amble-releases-feed): added in v0.2.4, may be removed from 2027-01-01 (ADR-0407).
  githubFeed("amble-releases"),
]);

const FEED_KEYS = ["owner", "private", "provider", "releaseType", "repo"];

/** Exact match with an allowlisted feed. Extra keys (host, token, url) are refused. */
export function isAllowedUpdateFeed(feed: unknown): feed is UpdateFeed {
  if (feed === null || typeof feed !== "object") return false;
  const record = feed as Record<string, unknown>;
  if (Object.keys(record).sort().join(",") !== FEED_KEYS.join(",")) return false;
  return AMBLE_UPDATE_FEEDS.some((allowed) =>
    FEED_KEYS.every((key) => record[key] === (allowed as unknown as Record<string, unknown>)[key]),
  );
}

// A release file name or tag must stay one path segment below the feed's own
// /<owner>/<repo>/releases/download/<tag>/ directory. Absolute URLs, separators, dot segments,
// encodings, queries and fragments could leave it for another repository.
const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._ +-]{0,254}$/;

function isSafeSegment(value: unknown): boolean {
  return typeof value === "string" && SAFE_SEGMENT.test(value) && !value.includes("..");
}

export interface FeedUpdateInfo {
  version?: unknown;
  tag?: unknown;
  path?: unknown;
  files?: unknown;
  packages?: unknown;
}

/**
 * True only for a strictly newer version whose files all resolve inside the feed's own release.
 * Runs before electron-updater announces or downloads anything, for every feed.
 */
export function isTrustedUpdateInfo(info: FeedUpdateInfo, currentVersion: string): boolean {
  if (typeof info.version !== "string" || !isNewerVersion(info.version, currentVersion)) {
    return false;
  }
  if (info.tag !== undefined && info.tag !== null && !isSafeSegment(info.tag)) return false;
  if (info.path !== undefined && !isSafeSegment(info.path)) return false;
  if (!Array.isArray(info.files) || info.files.length === 0) return false;
  if (!info.files.every((file) => hasSafeField(file, "url"))) return false;
  if (info.packages === undefined || info.packages === null) return true;
  if (typeof info.packages !== "object") return false;
  return Object.values(info.packages as Record<string, unknown>).every((entry) =>
    hasSafeField(entry, "path"),
  );
}

function hasSafeField(entry: unknown, key: "url" | "path"): boolean {
  return (
    entry !== null &&
    typeof entry === "object" &&
    isSafeSegment((entry as Record<string, unknown>)[key])
  );
}

export interface FeedCheckResult {
  isUpdateAvailable: boolean;
  updateInfo: FeedUpdateInfo;
}

/** The part of electron-updater's AppUpdater this module drives. */
export interface FeedUpdater<R extends FeedCheckResult> {
  setFeedURL(options: UpdateFeed): void;
  checkForUpdates(): Promise<R | null>;
  isUpdateSupported: (info: never) => boolean | Promise<boolean>;
}

type SupportCheck = (info: FeedUpdateInfo) => boolean | Promise<boolean>;

export interface OrderedUpdateFeeds<R extends FeedCheckResult> {
  /** Primary first; the next feed only when the earlier one failed or had nothing newer. */
  check(): Promise<R | null>;
  /** True for electron-updater's error event from a feed whose failure falls through. */
  isFallThroughError(message: unknown): boolean;
  /** Wraps a support check so the feed guard always runs first. Idempotent. */
  guard(inner: unknown): SupportCheck;
}

const CHECK_ERROR_PREFIX = "Cannot check for updates";

export function createOrderedUpdateFeeds<R extends FeedCheckResult>(deps: {
  updater: FeedUpdater<R>;
  currentVersion: () => string;
  feeds?: readonly UpdateFeed[];
  log?: (message: string, details: object) => void;
}): OrderedUpdateFeeds<R> {
  const feeds = deps.feeds ?? AMBLE_UPDATE_FEEDS;
  if (feeds.length === 0 || !feeds.every(isAllowedUpdateFeed)) {
    throw new Error(
      "Amble updates accept only the AmbleCode/Amble and AmbleCode/amble-releases feeds.",
    );
  }
  const guards = new WeakSet<SupportCheck>();
  let fallingThrough = false;
  let inFlight: Promise<R | null> | null = null;

  function guard(inner: unknown): SupportCheck {
    if (typeof inner === "function" && guards.has(inner as SupportCheck)) {
      return inner as SupportCheck;
    }
    const wrapped: SupportCheck = async (info) => {
      if (!isTrustedUpdateInfo(info, deps.currentVersion())) return false;
      return typeof inner === "function" ? Boolean(await (inner as SupportCheck)(info)) : true;
    };
    guards.add(wrapped);
    return wrapped;
  }

  async function run(): Promise<R | null> {
    // Re-applied before every check, so a later assignment cannot remove the guard.
    deps.updater.isUpdateSupported = guard(deps.updater.isUpdateSupported) as never;
    let lastError: unknown = null;
    let reachable = false;
    let lastResult: R | null = null;
    for (const [index, feed] of feeds.entries()) {
      const isLast = index === feeds.length - 1;
      deps.updater.setFeedURL({ ...feed });
      // The last feed's failure is the check's failure, unless an earlier feed already answered.
      fallingThrough = !isLast || reachable;
      try {
        const result = await deps.updater.checkForUpdates();
        if (result?.isUpdateAvailable) return result;
        reachable = true;
        lastResult = result ?? lastResult;
      } catch (error) {
        lastError = error;
        deps.log?.("[auto-updater] update feed unavailable", {
          repo: `${feed.owner}/${feed.repo}`,
        });
      } finally {
        fallingThrough = false;
      }
    }
    // A reachable feed with nothing newer outranks an unreachable one.
    if (reachable) return lastResult;
    throw lastError;
  }

  return {
    guard,
    check() {
      inFlight ??= run().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    isFallThroughError(message) {
      return (
        fallingThrough && typeof message === "string" && message.startsWith(CHECK_ERROR_PREFIX)
      );
    },
  };
}
