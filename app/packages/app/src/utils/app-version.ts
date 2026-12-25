// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import Constants from "expo-constants";
import { getInstalledDesktopAppVersion } from "@/desktop/host";
import ambleVersion from "../../amble-version.json";

function toVersionOrNull(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }

  return trimmed;
}

export function resolveAppVersion(): string | null {
  // On desktop the installed app is the truth: it is what Electron reports for
  // updates and what the bundled daemon reports over the wire. The bundled
  // amble-version.json only reflects the last renderer export, so an installed
  // build whose export is stale must not display a version it is not running.
  const installed = toVersionOrNull(getInstalledDesktopAppVersion());
  if (installed) {
    return installed;
  }

  // Native and browser builds have no installed host to ask, so the Amble release
  // identity in the bundle is their version. The Expo/Electron manifest can still
  // carry the foundation version, which would misreport the client.
  const amble = toVersionOrNull(ambleVersion.version);
  if (amble) {
    return amble;
  }

  const expoVersion = toVersionOrNull(Constants.expoConfig?.version);
  if (expoVersion) {
    return expoVersion;
  }

  const manifestVersion = toVersionOrNull(
    (Constants as unknown as { manifest?: { version?: unknown } }).manifest?.version,
  );
  if (manifestVersion) {
    return manifestVersion;
  }

  return null;
}
