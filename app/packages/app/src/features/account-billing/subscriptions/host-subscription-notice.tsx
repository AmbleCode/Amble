import { Alert } from "@/components/ui/alert";
import { useVisibleHostScope } from "@/hooks/use-visible-host-scope";
import { useHostRuntimeIsConnected, useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { TIER_RANK, normalizeTierId } from "./plans";
import { tierDisplayName, type DisplayTier } from "./tier-label";
import { useUpgrade } from "./upgrade";
import { areInAppSubscriptionsEnabled } from "./availability";

interface AccountPlan {
  known: boolean;
  connected: boolean;
  currentTier: DisplayTier | null;
}
const tierRank = (tier: DisplayTier): number => (tier === "free" ? 0 : TIER_RANK[tier]);

/** Display guidance only. Host leases and connection grants remain authoritative. */
export function hostSubscriptionNotice(input: {
  hostName: string;
  hostTier: DisplayTier | null;
  connected: boolean;
  developerAccess: boolean;
  account: AccountPlan;
}): { title: string; description: string } | null {
  const { hostName, hostTier, connected, developerAccess, account } = input;
  if (!areInAppSubscriptionsEnabled()) return null;
  if (!connected || !developerAccess || !hostTier) return null;
  const hostPlan = tierDisplayName(hostTier);
  if (hostTier === "free")
    return {
      title: `${hostName} uses Free`,
      description: `Features on this computer follow the account signed in to Amble on ${hostName}. Sign in there with a subscribed account to use Amble Premium or Amble Pro. Signing in on this device doesn’t change the computer’s plan.`,
    };
  if (!account.known) return null;
  if (
    account.connected &&
    account.currentTier &&
    tierRank(account.currentTier) > tierRank(hostTier)
  )
    return {
      title: `${hostName} uses ${hostPlan}`,
      description: `Your account on this device has ${tierDisplayName(account.currentTier)}. To use that plan on ${hostName}, sign in to Amble on that computer with the subscribed account.`,
    };
  if (!account.connected || account.currentTier === "free")
    return {
      title: `${hostName} provides ${hostPlan} access`,
      description: `Your Owner/Developer connection uses the plan of the account signed in to Amble on ${hostName}, even when you’re signed out on this device. Your connection permissions still apply.`,
    };
  return null;
}

export function HostSubscriptionNoticeView(props: Parameters<typeof hostSubscriptionNotice>[0]) {
  const notice = hostSubscriptionNotice(props);
  return notice ? <Alert {...notice} size="sm" testID="host-subscription-notice" /> : null;
}

export function HostSubscriptionNotice({
  serverId,
  account,
}: {
  serverId: string;
  account: AccountPlan;
}) {
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const info = useSessionStore((state) => state.sessions[serverId]?.serverInfo);
  if (!host) return null;
  return (
    <HostSubscriptionNoticeView
      hostName={hostDisplayName(host)}
      hostTier={normalizeTierId(info?.hostTier)}
      connected={connected}
      developerAccess={info?.permissions?.includes("workspace.write") ?? false}
      account={account}
    />
  );
}

/** Share one account billing reader across the selected computers. */
export function AccountHostSubscriptionNotices() {
  const { hosts } = useVisibleHostScope();
  const account = useUpgrade();
  return (
    <>
      {hosts.map((host) => (
        <HostSubscriptionNotice key={host.serverId} serverId={host.serverId} account={account} />
      ))}
    </>
  );
}
