import { LYRE_RELEASES_URL } from "@/features/navigation/branding/support";

export const INSTALL_METHODS = ["npm", "docker", "desktop"] as const;
export type InstallMethod = (typeof INSTALL_METHODS)[number];

export const DOWNLOAD_URL = `${LYRE_RELEASES_URL}/latest`;
/** The download page as someone types it on another device. */
export const DOWNLOAD_ADDRESS = DOWNLOAD_URL.replace("https://", "");
export const DOCKER_GUIDE_URL = "https://github.com/AmbleCode/Amble/blob/main/app/docs/docker.md";

// A shell reads the angle brackets as redirections, so pasting this without filling in a password
// starts nothing. A plain example value would publish a daemon anyone could sign in to.
const DOCKER_COMMAND = `docker run -d --name amble \\
  -p 6767:6767 \\
  -e AMBLE_PASSWORD=<your-password> \\
  -v "$PWD/amble-home:/home/paseo" \\
  -v "$PWD:/workspace" \\
  ghcr.io/amblecode/amble:latest-agents`;

export type InstallStepDetail =
  /** Text to copy. `copies` is what lands on the clipboard when it is more than what is shown. */
  | { kind: "copy"; text: string; copies?: string }
  | { kind: "download" }
  | { kind: "guide"; href: string };

export interface InstallStep {
  textKey: string;
  /** The label of the control the step names, so the step always matches what the user will see. */
  mentionsKey?: string;
  detail?: InstallStepDetail;
}

export interface InstallContext {
  /** The app has a QR scanner, so pairing ends in a code to scan instead of a link to paste. */
  canScan: boolean;
  /** The app runs on a phone, where a download would land on the wrong device. */
  onPhone: boolean;
}

export function installSteps(
  method: InstallMethod,
  { canScan, onPhone }: InstallContext,
): InstallStep[] {
  switch (method) {
    case "npm":
      return [
        {
          textKey: "welcomeInstall.install",
          detail: { kind: "copy", text: "npm install -g @amblecode/cli" },
        },
        { textKey: "welcomeInstall.npm.start", detail: { kind: "copy", text: "amble onboard" } },
        canScan
          ? { textKey: "welcomeInstall.npm.scanQrCode" }
          : {
              textKey: "welcomeInstall.npm.pasteLink",
              mentionsKey: "pairing.connectionMethods.pasteLink.title",
            },
      ];
    case "docker":
      return [
        {
          textKey: "welcomeInstall.docker.run",
          detail: { kind: "copy", text: DOCKER_COMMAND },
        },
        {
          textKey: "welcomeInstall.docker.connect",
          mentionsKey: "pairing.connectionMethods.direct.title",
          detail: { kind: "guide", href: DOCKER_GUIDE_URL },
        },
      ];
    case "desktop":
      return [
        {
          textKey: "welcomeInstall.install",
          detail: onPhone
            ? { kind: "copy", text: DOWNLOAD_ADDRESS, copies: DOWNLOAD_URL }
            : { kind: "download" },
        },
        { textKey: "welcomeInstall.desktop.openSettings", mentionsKey: "devices.title" },
        {
          textKey: "welcomeInstall.desktop.pairDevice",
          mentionsKey: "settings.host.pairDevices.rowTitle",
        },
      ];
  }
}
