// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { PendingOpenProjectStore } from "../pending-open-project-store.js";

export interface OwnedDesktopWindow<TNavigationTarget> {
  webContentsId: number;
  isDestroyed(): boolean;
  isVisible(): boolean;
  isMinimized(): boolean;
  restore(): void;
  show(): void;
  focus(): void;
  sendNavigation(target: TNavigationTarget): void;
}

interface DesktopWindowOwnerPort<TNavigationTarget> {
  create(input: {
    initialRoute: string | null;
    restoreWindowState: boolean;
    onCreated(webContentsId: number): void;
    onClosed(webContentsId: number): void;
  }): Promise<OwnedDesktopWindow<TNavigationTarget>>;
  windows(): OwnedDesktopWindow<TNavigationTarget>[];
  focusedWindow(): OwnedDesktopWindow<TNavigationTarget> | null;
  navigationRoute(target: TNavigationTarget): string;
  deliverNavigation(webContentsId: number, target: TNavigationTarget): TNavigationTarget | null;
}

export interface DesktopWindowOwner<TNavigationTarget> {
  openPrimary(input?: {
    initialRoute?: string | null;
    pendingProjectPath?: string | null;
  }): Promise<void>;
  openAdditional(input?: { pendingProjectPath?: string | null }): Promise<void>;
  openFromLaunch(input?: { pendingProjectPath?: string | null }): Promise<void>;
  openOrFocusNavigation(
    target: TNavigationTarget,
    options?: { preferredWindow?: OwnedDesktopWindow<TNavigationTarget> | null },
  ): Promise<void>;
  focusPrimary(): Promise<void>;
  restoreWhenActivated(): Promise<void>;
  takePendingProject(webContentsId: number): string | null;
}

export function createDesktopWindowOwner<TNavigationTarget>(
  port: DesktopWindowOwnerPort<TNavigationTarget>,
): DesktopWindowOwner<TNavigationTarget> {
  const pendingProjects = new PendingOpenProjectStore();
  let navigationWindowCreation: Promise<void> | null = null;
  let primaryWindowCreation: Promise<void> | null = null;

  const pickWindow = (): OwnedDesktopWindow<TNavigationTarget> | null => {
    const windows = port.windows();
    const candidate =
      port.focusedWindow() ?? windows.find((window) => window.isVisible()) ?? windows[0];
    if (!candidate || candidate.isDestroyed()) return null;
    return candidate;
  };

  const focusWindow = (window: OwnedDesktopWindow<TNavigationTarget>): void => {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };

  const open = async (input: {
    initialRoute: string | null;
    pendingProjectPath: string | null;
    restoreWindowState: boolean;
  }): Promise<void> => {
    await port.create({
      initialRoute: input.initialRoute,
      restoreWindowState: input.restoreWindowState,
      onCreated: (webContentsId) => {
        pendingProjects.set(webContentsId, input.pendingProjectPath);
      },
      onClosed: (webContentsId) => {
        pendingProjects.delete(webContentsId);
      },
    });
  };

  const owner: DesktopWindowOwner<TNavigationTarget> = {
    openPrimary: (input = {}) =>
      open({
        initialRoute: input.initialRoute ?? null,
        pendingProjectPath: input.pendingProjectPath ?? null,
        restoreWindowState: true,
      }),
    openAdditional: (input = {}) =>
      open({
        initialRoute: null,
        pendingProjectPath: input.pendingProjectPath ?? null,
        restoreWindowState: false,
      }),
    async openFromLaunch(input = {}) {
      if (input.pendingProjectPath) {
        await owner.openAdditional(input);
        return;
      }
      await owner.focusPrimary();
    },
    async openOrFocusNavigation(target, options) {
      const preferred = options?.preferredWindow;
      const owned =
        preferred &&
        !preferred.isDestroyed() &&
        port.windows().some((candidate) => candidate.webContentsId === preferred.webContentsId);
      const window = owned ? preferred : pickWindow();
      if (!window) {
        if (!navigationWindowCreation) {
          navigationWindowCreation = owner
            .openPrimary({ initialRoute: port.navigationRoute(target) })
            .finally(() => {
              navigationWindowCreation = null;
            });
          await navigationWindowCreation;
          return;
        }
        await navigationWindowCreation;
        await owner.openOrFocusNavigation(target, options);
        return;
      }
      focusWindow(window);
      const deliverable = port.deliverNavigation(window.webContentsId, target);
      if (deliverable) window.sendNavigation(deliverable);
    },
    async focusPrimary() {
      const window = pickWindow();
      if (!window) {
        // Several relaunches can arrive while the first replacement window loads.
        if (!primaryWindowCreation) {
          primaryWindowCreation = owner.openPrimary().finally(() => {
            primaryWindowCreation = null;
          });
        }
        await primaryWindowCreation;
        return;
      }
      focusWindow(window);
    },
    async restoreWhenActivated() {
      if (port.windows().length === 0) await owner.openPrimary();
    },
    takePendingProject: (webContentsId) => pendingProjects.take(webContentsId),
  };
  return owner;
}
