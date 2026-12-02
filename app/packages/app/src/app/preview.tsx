import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { Platform } from "react-native";
import { PreviewInvitationScreen } from "@/features/pairing/invitation-link";
import { isLocalPreviewHost } from "@/utils/local-preview-origin";

export default function PreviewInvitationRoute() {
  const params = useLocalSearchParams<{ "#": string | string[] }>();
  const router = useRouter();
  // A browser on the host's own machine keeps the iframe viewer. Anywhere else
  // the saved apps live in the stream surface, and `/viewer` would bounce to
  // onboarding because it has no loopback bridge to show them with.
  const remote =
    Platform.OS === "web" && typeof window !== "undefined" && !isLocalPreviewHost(window.location);
  const openApps = useCallback(
    () => router.replace(remote ? "/shared-app" : "/viewer"),
    [router, remote],
  );
  const leave = useCallback(() => router.replace("/welcome?manage=1"), [router]);
  return (
    <PreviewInvitationScreen
      fragment={params["#"]}
      onSaved={openApps}
      onCheckApps={openApps}
      onLeave={leave}
    />
  );
}
