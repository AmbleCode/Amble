export type InstallStage =
  | "request"
  | "host"
  | "check"
  | "configuration"
  | "prepare"
  | "activate"
  | "verify";

const failures = {
  PROVIDER_INSTALL_CANCELLED:
    "Installation cancelled. Choose Install and continue when you are ready.",
  PROVIDER_INSTALL_BUSY:
    "Another provider installation is running on this computer. Wait for it to finish, then try again.",
  PROVIDER_INSTALL_CLOSED:
    "The host installer is shutting down. Reconnect to the selected computer, then try again.",
  PROVIDER_INSTALL_UNAVAILABLE:
    "This provider has no automatic installer on this host. Use its official installation instructions.",
  PROVIDER_INSTALL_UPDATE_UNAVAILABLE:
    "This host has no bundled update for this provider. Check its installed version in Settings > AI & agents.",
  PROVIDER_INSTALL_REVOKED:
    "Installation access was revoked. Ask the computer owner to restore host-management access before trying again.",
  PROVIDER_INSTALL_UNTRUSTED_REQUEST:
    "This window cannot use the installer. Open setup in the Amble desktop app and try again.",
  PROVIDER_INSTALL_INVALID_REQUEST:
    "The installation request was invalid. Close setup, reopen it and try again. If it repeats, update Amble.",
  PROVIDER_INSTALL_LOCAL_HOST_REQUIRED:
    "Amble could not confirm the local host. Reconnect to the selected computer and open setup again.",
  PROVIDER_INSTALL_HOST_MISMATCH:
    "The connected computer does not match the selected host. Select the intended computer and open setup again.",
  PROVIDER_INSTALL_CUSTOM_COMMAND:
    "This provider uses a custom launch command. Review it in Settings > AI & agents; Amble will not replace it automatically.",
  PROVIDER_INSTALL_CONFIG_CHANGED:
    "Provider settings changed during installation. Check the current settings, then try again.",
  PROVIDER_INSTALL_DISK_FULL:
    "The host ran out of storage during installation. Free disk space on the selected computer, then try again.",
  PROVIDER_INSTALL_PERMISSION:
    "The host denied file access during installation. Check Amble's storage permissions and security-software alerts on that computer.",
  PROVIDER_INSTALL_FILE_BUSY:
    "An installation file is in use on the host. Close programs using it, then try again.",
  PROVIDER_INSTALL_DNS:
    "The host could not find the download server. Check that computer's internet connection and DNS settings, then try again.",
  PROVIDER_INSTALL_CONNECTION_REFUSED:
    "The download connection was refused. Check firewall or proxy rules on the host, then try again.",
  PROVIDER_INSTALL_CONNECTION_RESET:
    "The download connection was interrupted. Check the host's internet connection, then try again.",
  PROVIDER_INSTALL_NETWORK_UNREACHABLE:
    "The host cannot reach the download network. Check its internet, VPN and proxy settings, then try again.",
  PROVIDER_INSTALL_TIMEOUT:
    "An installation step timed out on the host. Check its internet connection and try again; a slow download may need more time.",
  PROVIDER_INSTALL_CERTIFICATE:
    "The host could not verify the download server's certificate. Check its date, time and trusted certificates, or ask your network administrator.",
  PROVIDER_INSTALL_DOWNLOAD_DENIED:
    "The download server denied access. Check the host's network restrictions or ask your network administrator.",
  PROVIDER_INSTALL_PROXY_AUTH:
    "The host's proxy requires sign-in. Ask your network administrator about access to nodejs.org and registry.npmjs.org.",
  PROVIDER_INSTALL_DOWNLOAD_NOT_FOUND:
    "The required download was not found on the server. Update Amble or use the provider's official installation instructions.",
  PROVIDER_INSTALL_RATE_LIMITED:
    "The download server is limiting requests. Wait a few minutes, then try again.",
  PROVIDER_INSTALL_DOWNLOAD_UNAVAILABLE:
    "The download server reported a temporary failure. Wait a few minutes, then try again.",
  PROVIDER_INSTALL_DOWNLOAD:
    "The host could not download the installer. The exact cause is unknown. Check its internet access, then try again.",
  PROVIDER_INSTALL_INTEGRITY:
    "The download failed its integrity check. Amble stopped it for safety. Retry; if it repeats, update Amble or contact Amble support.",
  PROVIDER_INSTALL_PLATFORM:
    "This installer does not support the host's operating system or processor. Use the provider's official instructions to check supported systems.",
  PROVIDER_INSTALL_ARCHIVE:
    "Amble could not safely unpack the installer. Retry the download; if it repeats, update Amble or contact Amble support.",
  PROVIDER_INSTALL_ASSETS:
    "Amble's bundled installation files are missing or invalid. Update or reinstall Amble on the host, then try again.",
  PROVIDER_INSTALL_PACKAGE_CONFLICT:
    "The bundled provider dependencies could not be installed together. Update Amble or contact Amble support.",
  PROVIDER_INSTALL_PACKAGE_SETUP:
    "The provider's package installer failed on the host. Its exact cause is unknown. Retry or use the official installation instructions.",
  PROVIDER_INSTALL_RUNTIME:
    "Amble could not prepare its private installer runtime on the host. Retry; if it repeats, update Amble or contact Amble support.",
  PROVIDER_INSTALL_BINARY:
    "The installed provider's launch files are missing or invalid. Retry installation; if it repeats, update Amble or use the official instructions.",
  PROVIDER_INSTALL_LAUNCH:
    "The installed provider could not start on the host. Check security-software alerts and system requirements, then retry.",
  PROVIDER_INSTALL_RECEIPT:
    "Amble could not save the installation record on the host. Check storage permissions and free space, then try again.",
  PROVIDER_INSTALL_CHECK:
    "The host could not find the provider after installation. Choose Check again; if it is still missing, retry installation.",
  PROVIDER_INSTALL_VERSION_CHECK:
    "The installed provider did not report the required version. Check its version in Settings > AI & agents, then retry the update.",
  PROVIDER_INSTALL_HOST_UNAVAILABLE:
    "Amble could not contact the selected host's installer. Reconnect to that computer, then try again.",
  PROVIDER_INSTALL_PREFLIGHT:
    "Amble could not check whether this provider is installed. Choose Check again before retrying installation.",
  PROVIDER_INSTALL_CHECK_TIMEOUT:
    "Checking whether this provider is installed timed out. Choose Check again before retrying installation.",
  PROVIDER_INSTALL_CONFIGURATION:
    "Amble could not read the host's provider settings. Check the host connection and your management access, then reopen setup.",
  PROVIDER_INSTALL_ACTIVATION:
    "Amble could not confirm activation on the host. The files were kept. Choose Check again before retrying installation.",
  PROVIDER_INSTALL_NODE_DECLINED:
    "Node.js and npm were not installed, so nothing was set up. Install Node.js yourself and choose Check again, or choose Install and continue to allow Amble to do it.",
  PROVIDER_INSTALL_NODE_CONSENT_EXPIRED:
    "No answer was given about installing Node.js and npm, so nothing was installed. Choose Install and continue to start again.",
  PROVIDER_INSTALL_FAILED:
    "Installation failed for an unknown reason. Retry or use the provider's official instructions. Contact Amble support if it repeats.",
} as const;

const reasons: Record<string, keyof typeof failures> = {
  ENOSPC: "PROVIDER_INSTALL_DISK_FULL",
  EDQUOT: "PROVIDER_INSTALL_DISK_FULL",
  EACCES: "PROVIDER_INSTALL_PERMISSION",
  EPERM: "PROVIDER_INSTALL_PERMISSION",
  EBUSY: "PROVIDER_INSTALL_FILE_BUSY",
  ETXTBSY: "PROVIDER_INSTALL_FILE_BUSY",
  ENOTFOUND: "PROVIDER_INSTALL_DNS",
  EAI_AGAIN: "PROVIDER_INSTALL_DNS",
  ECONNREFUSED: "PROVIDER_INSTALL_CONNECTION_REFUSED",
  ECONNRESET: "PROVIDER_INSTALL_CONNECTION_RESET",
  ENETUNREACH: "PROVIDER_INSTALL_NETWORK_UNREACHABLE",
  EHOSTUNREACH: "PROVIDER_INSTALL_NETWORK_UNREACHABLE",
  ETIMEDOUT: "PROVIDER_INSTALL_TIMEOUT",
  ESOCKETTIMEDOUT: "PROVIDER_INSTALL_TIMEOUT",
  UND_ERR_CONNECT_TIMEOUT: "PROVIDER_INSTALL_TIMEOUT",
  UND_ERR_HEADERS_TIMEOUT: "PROVIDER_INSTALL_TIMEOUT",
  UND_ERR_BODY_TIMEOUT: "PROVIDER_INSTALL_TIMEOUT",
  CERT_HAS_EXPIRED: "PROVIDER_INSTALL_CERTIFICATE",
  DEPTH_ZERO_SELF_SIGNED_CERT: "PROVIDER_INSTALL_CERTIFICATE",
  SELF_SIGNED_CERT_IN_CHAIN: "PROVIDER_INSTALL_CERTIFICATE",
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: "PROVIDER_INSTALL_CERTIFICATE",
  UNABLE_TO_GET_ISSUER_CERT_LOCALLY: "PROVIDER_INSTALL_CERTIFICATE",
  ERR_TLS_CERT_ALTNAME_INVALID: "PROVIDER_INSTALL_CERTIFICATE",
  EINTEGRITY: "PROVIDER_INSTALL_INTEGRITY",
  EBADPLATFORM: "PROVIDER_INSTALL_PLATFORM",
  EBADENGINE: "PROVIDER_INSTALL_PLATFORM",
  E401: "PROVIDER_INSTALL_DOWNLOAD_DENIED",
  E403: "PROVIDER_INSTALL_DOWNLOAD_DENIED",
  E407: "PROVIDER_INSTALL_PROXY_AUTH",
  E404: "PROVIDER_INSTALL_DOWNLOAD_NOT_FOUND",
  E429: "PROVIDER_INSTALL_RATE_LIMITED",
  E500: "PROVIDER_INSTALL_DOWNLOAD_UNAVAILABLE",
  E502: "PROVIDER_INSTALL_DOWNLOAD_UNAVAILABLE",
  E503: "PROVIDER_INSTALL_DOWNLOAD_UNAVAILABLE",
  E504: "PROVIDER_INSTALL_DOWNLOAD_UNAVAILABLE",
  ERESOLVE: "PROVIDER_INSTALL_PACKAGE_CONFLICT",
  EUSAGE: "PROVIDER_INSTALL_ASSETS",
  TOOL_RUNTIME_PLATFORM: "PROVIDER_INSTALL_PLATFORM",
  TOOL_RUNTIME_DOWNLOAD: "PROVIDER_INSTALL_DOWNLOAD",
  TOOL_RUNTIME_INTEGRITY: "PROVIDER_INSTALL_INTEGRITY",
  TOOL_RUNTIME_ARCHIVE: "PROVIDER_INSTALL_ARCHIVE",
  TOOL_RUNTIME_SETUP: "PROVIDER_INSTALL_PACKAGE_SETUP",
  TOOL_RUNTIME_CANCELLED: "PROVIDER_INSTALL_CANCELLED",
  PROVIDER_SETUP_TIMEOUT: "PROVIDER_INSTALL_CHECK_TIMEOUT",
};

export function providerInstallFailure(error: unknown, stage: InstallStage = "request") {
  const value =
    error instanceof Error ? (error as Error & { code?: string; reason?: string }) : undefined;
  const source = value?.code ?? value?.message;
  const reasonCode = (reason: string | undefined) =>
    reason && Object.hasOwn(reasons, reason) ? reasons[reason] : undefined;
  const code =
    reasonCode(value?.reason) ||
    (source && Object.hasOwn(failures, source) ? (source as keyof typeof failures) : undefined) ||
    reasonCode(source) ||
    (
      {
        host: "PROVIDER_INSTALL_HOST_UNAVAILABLE",
        check: "PROVIDER_INSTALL_PREFLIGHT",
        configuration: "PROVIDER_INSTALL_CONFIGURATION",
        activate: "PROVIDER_INSTALL_ACTIVATION",
        verify: "PROVIDER_INSTALL_CHECK",
        prepare: "PROVIDER_INSTALL_FAILED",
        request: "PROVIDER_INSTALL_FAILED",
      } as const
    )[stage];
  return { code, message: failures[code] };
}
