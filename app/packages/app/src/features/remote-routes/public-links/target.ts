import { create } from "zustand";

export interface PublicLinkTarget {
  serverId: string;
  workspaceId: string;
  scriptName: string;
}

/** The service whose public link sheet is open. */
export const usePublicLinkTarget = create<{ target: PublicLinkTarget | null }>(() => ({
  target: null,
}));

export function openPublicLinkSheet(target: PublicLinkTarget): void {
  usePublicLinkTarget.setState({ target });
}

export function closePublicLinkSheet(): void {
  usePublicLinkTarget.setState({ target: null });
}
