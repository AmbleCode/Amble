type Action = "status" | "install" | "cancel";
const messages: Record<string, string> = {
  PROVIDER_INSTALL_BUSY:
    "Another provider installation is running on this computer. Wait for it to finish, then try again.",
  PROVIDER_INSTALL_UNAVAILABLE:
    "This host cannot install this provider automatically. Use the provider's official installation instructions.",
  PROVIDER_INSTALL_CLOSED:
    "The host installer is shutting down. Reconnect to that computer, then try again.",
  PROVIDER_INSTALL_REVOKED:
    "Installation access was revoked. Ask someone with Full Access to restore host-management access.",
  PROVIDER_INSTALL_LOCAL_HOST_REQUIRED:
    "Amble could not confirm the local host. Reconnect to the selected computer and open setup again.",
  PROVIDER_INSTALL_UNTRUSTED_REQUEST:
    "This window cannot use the installer. Open setup in the Amble desktop app and try again.",
  PROVIDER_INSTALL_INVALID_REQUEST:
    "The installation request was invalid. Close setup, reopen it and try again. If it repeats, update Amble.",
  permission_denied:
    "You do not have permission to install software on this host. Ask someone with Full Access for host-management access.",
};

export function installRequestFailure(error: unknown, action: Action): string {
  const value = error instanceof Error ? (error as Error & { code?: string }) : undefined;
  // Electron wraps errors with an invocation prefix. Accept only a known final
  // code, never display the arbitrary message or any of that prefix.
  const code = value?.code ?? value?.message.match(/(?:^|: )(PROVIDER_INSTALL_[A-Z_]+)$/)?.[1];
  if (code && Object.hasOwn(messages, code)) return messages[code];
  const fallback = {
    status:
      "Amble could not read installation status from the selected host. Reconnect to that computer, then check again.",
    install:
      "Amble could not confirm whether installation started on the host. Reconnect and choose Check again before retrying installation.",
    cancel:
      "Amble could not confirm cancellation. Installation may still be running on the host. Reconnect and check its status.",
  }[action];
  return fallback;
}
