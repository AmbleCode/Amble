export interface StudioDesktopClientState {
  isConnected: boolean;
  getLastServerInfoMessage(): { features?: { streamWholeDesktop?: boolean } } | null;
}
/** UI-free scope/DI contract; the app supplies its existing screen renderer. */
export function createStudioDesktopScopeAdapter<
  TProps extends { serverId: string },
  TResult,
>(deps: {
  selectedServerId(): string | null;
  getClient(serverId: string): StudioDesktopClientState | null;
  render(input: TProps): TResult;
}) {
  return {
    getAvailability(serverId: string) {
      if (serverId !== deps.selectedServerId()) throw new Error("STREAM_ACCESS_DENIED");
      const client = deps.getClient(serverId);
      return {
        connected: client?.isConnected === true,
        supported: client?.getLastServerInfoMessage()?.features?.streamWholeDesktop === true,
      };
    },
    render(input: TProps): TResult {
      if (input.serverId !== deps.selectedServerId()) throw new Error("STREAM_ACCESS_DENIED");
      return deps.render(input);
    },
  };
}
