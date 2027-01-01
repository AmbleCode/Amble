import { useLocalSearchParams, useRouter } from "expo-router";
import { isWeb } from "@/constants/platform";
import { getDesktopHost } from "@/desktop/host";
import { holdTeamInvite } from "@/features/account-billing/organizations/invite-store";
import { isHostLinkCancelled } from "@/runtime/host-confirmation";
import { useCallback, useEffect, useMemo } from "react";
import { Linking } from "react-native";
import { RelayLinkLandingScreen } from "@/features/pairing/invitation-link/landing-screen";
import { readRelayFragment } from "@/features/pairing/invitation-link/relay-link";
import { useHostMutations } from "@/runtime/host-runtime";
import { buildOpenProjectRoute, buildSettingsSectionRoute } from "@/utils/host-routes";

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

  /** A team invite is kept, then accepted by a tap in Settings > Account. Nothing joins here. */
  const reviewTeamInvite = useCallback(
    async (value: string) => {
      await holdTeamInvite(value);
      router.replace(buildSettingsSectionRoute("account"));
    },
    [router],
  );
  // Inside the app there is no browser-or-app choice to make.
  const inApp = !isWeb || getDesktopHost() !== null;
  useEffect(() => {
    if (inApp && typeof fragment === "string" && fragment.startsWith("member="))
      void reviewTeamInvite(fragment.slice("member=".length)).catch(() => {});
  }, [fragment, inApp, reviewTeamInvite]);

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
      if (invitationFragment.startsWith("member=")) {
        await reviewTeamInvite(invitationFragment.slice("member=".length));
        return;
      }
      router.replace(`/preview#${invitationFragment}`);
    },
    [reviewTeamInvite, router, upsertConnectionFromOfferUrl],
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
