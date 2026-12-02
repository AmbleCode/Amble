export interface DetachedTabWindowRequest {
  route: string;
  token: string;
  privateBrowserId?: string;
}

/** Only an internal workspace route may be opened by the tab handoff IPC. */
export function readDetachedTabWindowRequest(value: unknown): DetachedTabWindowRequest | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { route, token, privateBrowserId } = value as Record<string, unknown>;
  if (
    typeof route !== "string" ||
    route.length > 2048 ||
    !/^\/h\/[A-Za-z0-9%._~-]+\/workspace\/[A-Za-z0-9%._~-]+$/.test(route) ||
    typeof token !== "string" ||
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(token) ||
    (privateBrowserId !== undefined &&
      (typeof privateBrowserId !== "string" ||
        privateBrowserId.length === 0 ||
        privateBrowserId.length > 256))
  ) {
    return null;
  }
  return {
    route,
    token,
    ...(typeof privateBrowserId === "string" ? { privateBrowserId } : {}),
  };
}
