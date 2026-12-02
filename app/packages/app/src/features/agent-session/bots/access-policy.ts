export type DotsAccess = "loading" | "allowed" | "viewer" | "unavailable";
export function dotsAccessState(input: {
  registryLoaded: boolean;
  hostCount: number;
  bridge: boolean;
  read: "loading" | "ready" | "unavailable";
  savedAppCount: number;
}): DotsAccess {
  if (!input.registryLoaded) return "loading";
  if (input.hostCount > 0 || !input.bridge) return "allowed";
  if (input.read === "loading") return "loading";
  if (input.read === "unavailable") return "unavailable";
  return input.savedAppCount > 0 ? "viewer" : "allowed";
}
