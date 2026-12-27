/* eslint-disable react-perf/jsx-no-new-function-as-prop -- These render callbacks compose each owner's current rows, rather than serving as event handlers. */
import { useEffect, useRef, type ReactElement, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { useIsFocused } from "expo-router/react-navigation";
import { SettingsCard } from "@/components/settings";
import { DangerousCommandPolicySettingsSection } from "@/features/safety/dangerous-commands";
import { LockedHostSettingsSection } from "@/features/host-presence/locked-host";
import { BrowserAgentAccessSettingsSection } from "@/features/browser-access/browser-agent-access";
import { BrowserPressGuardSettingsSection } from "@/features/browser-access/browser-press-guard";
import { WebAccessSettingsSection } from "@/features/browser-access/web-access";
import { HostWakeSettingsSection } from "@/features/host-presence/host-wake";
import { settingsStyles } from "@/styles/settings";
import { clearSettingsReveal, useSettingsRevealIntent } from "./settings-reveal";
import { shouldConsumeSettingsReveal } from "./settings-reveal-match";

function PressGuardAndWakeRows({
  serverId,
  revealSetup,
  renderRows,
}: {
  serverId: string;
  revealSetup: boolean;
  renderRows: (pressGuard: ReactNode, wake: ReactNode) => ReactElement | null;
}) {
  return (
    <BrowserPressGuardSettingsSection
      serverId={serverId}
      renderRows={(pressGuard) => (
        <HostWakeSettingsSection
          serverId={serverId}
          revealSetup={revealSetup}
          renderRows={(wake) => renderRows(pressGuard, wake)}
        />
      )}
    />
  );
}

/** Each owner supplies its available rows, so hidden features leave no empty dividers. */
export function HostPermissionOptionsCard({ serverId }: { serverId: string }) {
  const scopeRef = useRef<View>(null);
  const intent = useSettingsRevealIntent();
  const isFocused = useIsFocused();
  const revealSetup =
    shouldConsumeSettingsReveal(intent, isFocused, {
      kind: "host",
      section: "permissions",
      serverId,
    }) && intent?.anchor === "host-wake-setup-toggle";
  useEffect(() => {
    if (!revealSetup || !intent) return;
    if (Platform.OS !== "web") {
      clearSettingsReveal(intent.id);
      return;
    }
    let frame = 0;
    let attempts = 0;
    const reveal = () => {
      const scope = scopeRef.current;
      const target =
        scope instanceof HTMLElement
          ? scope.querySelector<HTMLElement>(
              '[data-testid="host-wake-setup-toggle"][aria-expanded="true"]',
            )
          : null;
      if (target && target.offsetParent !== null) {
        target.scrollIntoView({ block: "center" });
        target.focus({ preventScroll: true });
        clearSettingsReveal(intent.id);
      } else if (attempts++ < 60) {
        frame = requestAnimationFrame(reveal);
      }
    };
    frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [intent, revealSetup]);
  return (
    <DangerousCommandPolicySettingsSection
      key={serverId}
      serverId={serverId}
      renderRows={(dangerousCommands) => (
        <LockedHostSettingsSection
          serverId={serverId}
          renderRows={(lockedHost) => (
            <WebAccessSettingsSection
              serverId={serverId}
              renderRows={(webAccess) => (
                <BrowserAgentAccessSettingsSection
                  serverId={serverId}
                  renderRows={(browserAccess) => (
                    <PressGuardAndWakeRows
                      serverId={serverId}
                      revealSetup={revealSetup}
                      renderRows={(pressGuard, wake) =>
                        dangerousCommands ||
                        lockedHost ||
                        webAccess ||
                        browserAccess ||
                        pressGuard ||
                        wake ? (
                          <View ref={scopeRef} style={settingsStyles.section}>
                            <SettingsCard testID="host-options-settings">
                              {dangerousCommands}
                              {lockedHost}
                              {webAccess}
                              {browserAccess}
                              {pressGuard}
                              {wake}
                            </SettingsCard>
                          </View>
                        ) : null
                      }
                    />
                  )}
                />
              )}
            />
          )}
        />
      )}
    />
  );
}
