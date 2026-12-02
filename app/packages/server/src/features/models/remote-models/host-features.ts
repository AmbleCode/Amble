/**
 * What this host tells clients about models borrowed from other computers. Sessions always
 * mount the handlers; without these flags every client says to update the computer.
 * Authorization stays with each request.
 */
export function remoteModelHostFeatures(providers: { supportsRemoteTerminalTools?(): boolean }): {
  remoteModels: true;
  remoteModelTerminalTools?: true;
} {
  return {
    remoteModels: true,
    // COMPAT(remoteModelTerminalTools): only a host composed with the terminal owner runs them.
    ...(providers.supportsRemoteTerminalTools?.() ? { remoteModelTerminalTools: true } : {}),
  };
}
