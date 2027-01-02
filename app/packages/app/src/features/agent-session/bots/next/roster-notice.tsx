import { useMemo } from "react";
import { hostDisplayName } from "@/hosts/host-display-name";
import { useHostFeatureMap } from "@/runtime/host-features";
import { useHostRuntimeConnectionStatuses, useHosts } from "@/runtime/host-runtime";
import { useBotsWithheldHosts } from "../bots-withheld";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import { Notice } from "../kit/components";
import { useBotsStrings } from "../kit/strings";
import type { DotsData } from "../model";

/** Saved Bots remain on this device while their computer is unreachable; sync reads them again on reconnect. */
export function BotsRosterConnectionNotice({ data }: { data: DotsData }) {
  const { t } = useBotsStrings();
  const hosts = useHosts();
  const ids = useMemo(() => hosts.map((host) => host.serverId), [hosts]);
  const connections = useHostRuntimeConnectionStatuses(ids);
  const keepsBots = useHostFeatureMap(ids, "botSync");
  const withheld = useBotsWithheldHosts();
  const savedComputers = new Set(
    data.dots.map(
      (dot) =>
        resolveDotComputerServerId(dot, data.chats, data.runsOn) ?? dot.profileBinding?.serverId,
    ),
  );
  const offline = data.dots.length
    ? hosts.filter((host) => {
        const status = connections.get(host.serverId);
        return (
          (status === "offline" || status === "error") &&
          (keepsBots.get(host.serverId) === true || savedComputers.has(host.serverId))
        );
      })
    : [];
  const unpaired = hosts.find((host) => withheld.has(host.serverId));
  if (!offline.length && unpaired) {
    return (
      <Notice
        tone="warning"
        message={t(
          "To see Bots over a password connection, update {{computer}} or pair this device with it.",
          { computer: hostDisplayName(unpaired) },
        )}
      />
    );
  }
  return offline.length ? (
    <>
      {offline.map((host) => (
        <Notice
          key={host.serverId}
          tone="warning"
          message={t(
            "{{computer}} is offline. These are the last-known Bots. Reconnect to update the list.",
            { computer: hostDisplayName(host) },
          )}
        />
      ))}
    </>
  ) : (
    <Notice tone="warning" message={t("Connect a computer that keeps Bots to see them here.")} />
  );
}
