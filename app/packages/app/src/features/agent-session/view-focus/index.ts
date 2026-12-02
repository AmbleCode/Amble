import type {
  FocusViewArgs,
  ViewFocusTarget,
} from "@getpaseo/protocol/browser-automation/view-focus";
export { frameDesktopRegion } from "./frame";

interface RegisteredView {
  serverId: string;
  workspaceId?: string;
  title: string;
  available(): boolean;
  focus(args: FocusViewArgs): Promise<{ scale?: number }> | { scale?: number };
}
const views = new Map<string, RegisteredView>();
let nextView = 0;
const instanceId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** The viewer owns registration, readiness, authorization and disposal. No capture or input. */
export function registerDesktopFocusView(view: RegisteredView): () => void {
  const id = `desktop:${instanceId}:${++nextView}`;
  views.set(id, view);
  return () => {
    if (views.get(id) === view) views.delete(id);
  };
}

function eligible(view: RegisteredView, serverId: string, workspaceId: string): boolean {
  return (
    view.serverId === serverId &&
    (!view.workspaceId || view.workspaceId === workspaceId) &&
    view.available()
  );
}

export function listDesktopFocusViews(serverId: string, workspaceId: string): ViewFocusTarget[] {
  return [...views].flatMap(([targetId, view]) =>
    eligible(view, serverId, workspaceId)
      ? [{ targetId, title: view.title.slice(0, 1000), kind: "desktop" as const }]
      : [],
  );
}

export async function focusDesktopView(
  serverId: string,
  workspaceId: string,
  args: FocusViewArgs,
): Promise<{ scale?: number } | null> {
  const view = views.get(args.targetId);
  if (!view || !eligible(view, serverId, workspaceId) || args.url || args.ref) return null;
  const result = await view.focus(args);
  return views.get(args.targetId) === view && eligible(view, serverId, workspaceId) ? result : null;
}
