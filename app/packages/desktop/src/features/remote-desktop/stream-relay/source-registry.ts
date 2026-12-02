import { createHash } from "node:crypto";
import type {
  StreamProjectTool,
  StreamResolvedAppLaunchDocument,
  StreamSource,
  StreamSourceKind,
} from "@getpaseo/protocol/remote-desktop";
import type { StreamDesktopScreen } from "@getpaseo/protocol/whole-desktop";
import type { ProjectAppLaunchProfile } from "@getpaseo/protocol/host-settings";
import type { ResolveCaptureTargets } from "./capture-targets.js";

/**
 * Maps configured `remoteDesktop.streamApps` entries to `desktopCapturer`
 * sources without ever exposing a host handle or path.
 *
 * The settings entry keeps its opaque `id`; the capture target (an Electron
 * source id like `window:123:0`) stays in this registry. Targets are resolved
 * during `refresh` (async) and cached, because the engine's directory and
 * pipeline seams are synchronous and must fail closed on unknown ids.
 */

export interface ConfiguredStreamApp {
  id: string;
  kind: StreamSourceKind;
  /** Host path or command from settings. Never sent to a client. */
  targetRef: string;
  displayLabel?: string;
  projectTool?: StreamProjectTool;
  projectLaunch?: ProjectAppLaunchProfile;
}

export interface CaptureTarget {
  rawSourceId: string;
  /** Local portal-owned lease, never an Electron/OS capture source id. */
  portalLeaseId?: string;
  /** OS screen identity, when Electron supplied a verified display_id. Host-only. */
  displayId?: string;
  iconPngDataUrl?: string;
  screenBounds?: { x: number; y: number; width: number; height: number };
  /**
   * Matched capture-source name (a window title for window captures). Kept
   * host-side; the input sink uses it to map normalized pointer coordinates
   * into the captured window's client rectangle.
   */
  label?: string;
}

/** Callers get their own descriptor object; the registry keeps its stored copy. */
function copyScreenDescriptor(descriptor: StreamDesktopScreen): StreamDesktopScreen {
  return {
    id: descriptor.id,
    label: descriptor.label,
    width: descriptor.width,
    height: descriptor.height,
    ...(descriptor.refreshHz !== undefined ? { refreshHz: descriptor.refreshHz } : {}),
    ...(descriptor.kind ? { kind: descriptor.kind } : {}),
  };
}

export class StreamSourceRegistry {
  private readonly apps = new Map<string, ConfiguredStreamApp>();
  private readonly sourceAppIds = new Map<string, string | null>();
  private readonly targets = new Map<string, CaptureTarget>();
  private readonly appGenerations = new Map<string, number>();
  private readonly launches = new Map<
    string,
    {
      until: number;
      appId: string;
      result: Promise<import("@getpaseo/protocol/remote-desktop").StreamAppLaunchResult>;
    }
  >();
  private disposed = false;
  private readonly icons = new Map<string, string>();
  private readonly screens = new Map<
    string,
    { descriptor: StreamDesktopScreen; target: CaptureTarget }
  >();
  private readonly topologyListeners = new Set<() => void>();
  /**
   * True between a screen-topology event and the revalidated enumeration that
   * confirms the same screens. Screen ids stay listed and stable, but their
   * capture targets are not trustworthy, so nothing may resolve them.
   */
  private screensUncertain = false;

  constructor(
    private readonly resolveAppTarget: (app: ConfiguredStreamApp) => Promise<CaptureTarget | null>,
    private readonly resolveAppIcon: (
      app: ConfiguredStreamApp,
    ) => Promise<string | null> = async () => null,
    private readonly resolveAppTargets?: ResolveCaptureTargets,
    private readonly launcher?: {
      canLaunch(app: ConfiguredStreamApp): boolean;
      canLaunchDocument?(app: ConfiguredStreamApp): boolean;
      launch(
        app: ConfiguredStreamApp,
        isCurrent: () => boolean,
        document?: StreamResolvedAppLaunchDocument,
      ): Promise<void>;
    },
  ) {}

  /** Re-resolves every configured app; unresolved apps remain listed but closed. */
  async refresh(apps: readonly ConfiguredStreamApp[]): Promise<StreamSource[]> {
    const nextApps = new Map<string, ConfiguredStreamApp>();
    const nextTargets = new Map<string, CaptureTarget>();
    const nextIcons = new Map<string, string>();
    const targets = this.resolveAppTargets
      ? await this.resolveAppTargets(apps).catch(() => [])
      : undefined;
    for (const [index, app] of apps.entries()) {
      const target = targets
        ? (targets[index] ?? null)
        : await this.resolveAppTarget(app).catch(() => null);
      nextApps.set(app.id, copyConfiguredApp(app));
      if (target) nextTargets.set(app.id, { ...target });
      const retainedIcon =
        this.apps.get(app.id)?.targetRef === app.targetRef ? this.icons.get(app.id) : undefined;
      const icon =
        target?.iconPngDataUrl ??
        retainedIcon ??
        (await this.resolveAppIcon(app).catch(() => null));
      if (icon) nextIcons.set(app.id, icon);
    }
    this.invalidateChangedLaunches(nextApps);
    this.apps.clear();
    this.targets.clear();
    this.icons.clear();
    for (const [id, app] of nextApps) this.apps.set(id, app);
    this.refreshSourceAppIds(nextApps);
    for (const [id, target] of nextTargets) this.targets.set(id, target);
    for (const [id, icon] of nextIcons) this.icons.set(id, icon);
    return this.list();
  }

  private refreshSourceAppIds(apps: ReadonlyMap<string, ConfiguredStreamApp>): void {
    this.sourceAppIds.clear();
    for (const id of apps.keys()) {
      const sourceId = opaqueSourceId(id);
      // An ambiguous saved identifier must never select another app's window.
      this.sourceAppIds.set(sourceId, this.sourceAppIds.has(sourceId) ? null : id);
    }
  }

  private invalidateChangedLaunches(nextApps: ReadonlyMap<string, ConfiguredStreamApp>): void {
    for (const id of new Set([...this.apps.keys(), ...nextApps.keys()])) {
      const previous = this.apps.get(id);
      const next = nextApps.get(id);
      if (
        !next ||
        next.targetRef !== previous?.targetRef ||
        next.kind !== previous?.kind ||
        next.projectTool !== previous?.projectTool ||
        JSON.stringify(next.projectLaunch) !== JSON.stringify(previous?.projectLaunch)
      ) {
        this.appGenerations.set(id, (this.appGenerations.get(id) ?? 0) + 1);
        for (const [key, launch] of this.launches)
          if (launch.appId === id) this.launches.delete(key);
      }
    }
  }

  list(): StreamSource[] {
    const sources: StreamSource[] = [];
    for (const app of this.apps.values()) {
      const target = this.targets.get(app.id);
      sources.push({
        sourceId: opaqueSourceId(app.id),
        kind: app.kind,
        ...(app.projectTool
          ? {
              projectTool: app.projectTool,
            }
          : {}),
        ...(app.projectLaunch
          ? {
              projectLaunchTarget: app.projectLaunch.target,
              ...(app.projectLaunch.extensions
                ? { projectFileExtensions: [...app.projectLaunch.extensions] }
                : {}),
            }
          : {}),
        ...(app.projectTool || app.projectLaunch
          ? { documentLaunchAvailable: this.launcher?.canLaunchDocument?.(app) === true }
          : {}),
        title: app.displayLabel ?? defaultTitle(app),
        ...(this.icons.get(app.id) ? { iconPngDataUrl: this.icons.get(app.id)! } : {}),
        available: target !== undefined,
        ...(this.launcher?.canLaunch(app) ? { launchAvailable: true } : {}),
        controlAvailable:
          process.platform === "win32" && target?.rawSourceId.startsWith("window:") === true,
        // COMPAT(appWindowSize): no resize support is inferred for older engines or screens.
        ...(process.platform === "win32" && target?.rawSourceId.startsWith("window:") === true
          ? { windowResize: true }
          : {}),
      });
    }
    return sources;
  }

  dispose(): void {
    this.disposed = true;
    this.launches.clear();
  }

  async launch(
    sourceId: string,
    allowed: () => boolean = () => true,
    document?: StreamResolvedAppLaunchDocument,
  ): Promise<import("@getpaseo/protocol/remote-desktop").StreamAppLaunchResult> {
    const appId = this.sourceAppIds.get(sourceId);
    const app = appId ? this.apps.get(appId) : undefined;
    if (
      !allowed() ||
      this.disposed ||
      !app ||
      !this.launcher?.canLaunch(app) ||
      (document && !this.launcher.canLaunchDocument?.(app))
    )
      return { status: "denied", code: "STREAM_UNAVAILABLE" };
    const generation = this.appGenerations.get(app.id);
    const launchDocument = document ? { ...document } : undefined;
    const launchKey = JSON.stringify([
      app.id,
      launchDocument?.projectId,
      launchDocument?.kind,
      launchDocument?.projectRoot,
      launchDocument?.absolutePath,
    ]);
    const isCurrent = () =>
      allowed() && !this.disposed && this.appGenerations.get(app.id) === generation;
    // An already-open app is reused; repeated requests while it starts cannot launch duplicates.
    // An open window does not prove that it contains the requested document.
    if (!launchDocument && this.targets.has(app.id)) return { status: "started" };
    const existing = this.launches.get(launchKey);
    if (existing && existing.until > Date.now()) return existing.result;
    const result = this.launcher.launch(copyConfiguredApp(app), isCurrent, launchDocument).then(
      () =>
        isCurrent()
          ? { status: "started" as const }
          : { status: "denied" as const, code: "STREAM_REVOKED" as const },
      () => {
        if (this.launches.get(launchKey)?.result === result) this.launches.delete(launchKey);
        return { status: "denied" as const, code: "STREAM_UNAVAILABLE" as const };
      },
    );
    this.launches.set(launchKey, { appId: app.id, until: Date.now() + 60_000, result });
    return result;
  }

  /** Screen captures are separate from app listings and app grants. */
  setDesktopScreens(
    screens: readonly { descriptor: StreamDesktopScreen; target: CaptureTarget }[],
  ): void {
    this.screensUncertain = false;
    this.screens.clear();
    for (const screen of screens)
      this.screens.set(screen.descriptor.id, {
        descriptor: { ...screen.descriptor },
        target: { ...screen.target },
      });
    this.notifyTopology();
  }
  listDesktopScreens(): StreamDesktopScreen[] {
    return [...this.screens.values()].map(({ descriptor }) => copyScreenDescriptor(descriptor));
  }

  /**
   * Marks every screen capture target as unconfirmed, before any enumeration.
   *
   * A topology event means the previously captured geometry may no longer
   * describe the selected screen. Screen ids stay listed and stable so a
   * viewer keeps its source, but resolution fails closed until
   * `setDesktopScreens` publishes a fresh exact enumeration. Subscribers learn
   * about both transitions through `onDesktopTopologyChange`.
   */
  invalidateDesktopScreens(): void {
    if (this.screensUncertain) return;
    this.screensUncertain = true;
    this.notifyTopology();
  }
  /** True while screen targets are unconfirmed after a topology event. */
  desktopScreensUncertain(): boolean {
    return this.screensUncertain;
  }
  /**
   * Fires when screen targets become unconfirmed and again when a fresh
   * enumeration publishes them. A subscriber that binds input must re-resolve
   * its exact target on every notification.
   */
  onDesktopTopologyChange(listener: () => void): () => void {
    this.topologyListeners.add(listener);
    return () => {
      this.topologyListeners.delete(listener);
    };
  }
  private notifyTopology(): void {
    for (const listener of Array.from(this.topologyListeners)) listener();
  }

  has(sourceId: string): boolean {
    return this.resolveSource(sourceId) !== null;
  }

  /** Opaque id -> resolved capture target. Null fails closed. */
  resolveTarget(sourceId: string): CaptureTarget | null {
    const screen = this.screens.get(sourceId);
    // An unconfirmed screen keeps its id but loses its mapping: normalized
    // pointer input must never be injected through stale geometry.
    if (screen) return this.screensUncertain ? null : { ...screen.target };
    const appId = this.sourceAppIds.get(sourceId);
    if (!appId) return null;
    const target = this.targets.get(appId);
    return target ? { ...target } : null;
  }

  /** Opaque id -> Electron source id. Null fails closed. */
  resolveSource(sourceId: string): string | null {
    return this.resolveTarget(sourceId)?.rawSourceId ?? null;
  }
}

/** Stable, path-free id: settings ids are already opaque; hash anything else. */
function opaqueSourceId(appId: string): string {
  if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(appId)) return appId;
  return `app-${createHash("sha256").update(appId).digest("hex").slice(0, 16)}`;
}

function defaultTitle(app: ConfiguredStreamApp): string {
  if (app.kind === "unity-project") return "Unity project";
  if (app.kind === "file") return "File";
  return "Command";
}

function copyConfiguredApp(app: ConfiguredStreamApp): ConfiguredStreamApp {
  return {
    ...app,
    ...(app.projectLaunch
      ? {
          projectLaunch: {
            ...app.projectLaunch,
            arguments: [...app.projectLaunch.arguments],
            ...(app.projectLaunch.extensions
              ? { extensions: [...app.projectLaunch.extensions] }
              : {}),
          },
        }
      : {}),
  };
}
