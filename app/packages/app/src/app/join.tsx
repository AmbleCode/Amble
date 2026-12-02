import { useLocalSearchParams, useRouter } from "expo-router";
import { isHostLinkCancelled } from "@/runtime/host-confirmation";
import { useCallback, useMemo } from "react";
import { Linking } from "react-native";
import { RelayLinkLandingScreen } from "@/features/pairing/invitation-link/landing-screen";
import { readRelayFragment } from "@/features/pairing/invitation-link/relay-link";
import { useHostMutations } from "@/runtime/host-runtime";
import { buildOpenProjectRoute } from "@/utils/host-routes";

/**
 * Public landing route for a relay link (`/join#offer=...`, `#invite=...`,
 * `#teaminvite=...`). It hands off to the same enrollment path the app already
 * uses for pasted links: owner offers go through `upsertConnectionFromOfferUrl`,
 * app/team invitations go through the existing `/preview` accept screen.
 */
export default function RelayLinkRoute() {
  const params = useLocalSearchParams<{ "#"?: string | string[] }>();
  const router = useRouter();
  const { upsertConnectionFromOfferUrl } = useHostMutations();

  const fragment = useMemo(
    () =>
      readRelayFragment(
        params["#"],
        typeof window === "undefined" ? undefined : window.location?.hash,
      ),
    [params],
  );

  const continueInBrowser = useCallback(
    async (webLink: string) => {
      if (webLink.includes("#offer=")) {
        try {
          await upsertConnectionFromOfferUrl(webLink);
        } catch (error) {
          // Declining the host confirmation must not read as a refused code.
          if (isHostLinkCancelled(error)) return;
          throw error;
        }
        router.replace(buildOpenProjectRoute());
        return;
      }
      const invitationFragment = webLink.slice(webLink.indexOf("#") + 1);
      router.replace(`/preview#${invitationFragment}`);
    },
    [router, upsertConnectionFromOfferUrl],
  );

  const openDesktop = useCallback((deepLink: string) => {
    if (typeof window !== "undefined" && window.location) {
      window.location.href = deepLink;
      return;
    }
    void Linking.openURL(deepLink).catch(() => {});
  }, []);

  const openDownload = useCallback((url: string) => {
    void Linking.openURL(url).catch(() => {});
  }, []);

  const leave = useCallback(() => router.replace("/welcome?manage=1"), [router]);

  return (
    <RelayLinkLandingScreen
      fragment={fragment}
      onContinueInBrowser={continueInBrowser}
      onOpenDesktop={openDesktop}
      onOpenDownload={openDownload}
      onLeave={leave}
    />
  );
}
