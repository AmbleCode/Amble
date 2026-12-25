import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import CircleHelp from "lucide-react-native/icons/circle-question-mark";
import { useTranslation } from "react-i18next";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useVoiceOptional } from "@/contexts/voice-context";
import { useAppVisible } from "@/hooks/use-app-visible";
import { ICON_SIZE } from "@/styles/theme";
import { useDotsAccess } from "../access";
import { usePet } from "@/features/agent-session/bots/pets";
import { useMascotChoice } from "../mascot-choice";
import { BotsPersonaMascot } from "./persona-mascot";
import { createBotsPersonaModel, type BotsPersonaPorts } from "./persona-model";
import { createBotsPersonaPorts } from "./persona-host";
import {
  ACTIVITY_NOT_CHECKED_LABEL,
  type BotsPersonaSnapshot,
  type BotsPersonaTarget,
} from "./persona-state";

export interface BotsPersonaStatusProps {
  dotId: string;
  name: string;
  targets: readonly BotsPersonaTarget[];
  active?: boolean;
  compact?: boolean;
  showName?: boolean;
  /** Hide the status text and keep it as the accessible label; for tight spots like the header. */
  showStatus?: boolean;
  /** Mascot size in px, for a slot that is not the in-chat strip. */
  mascotSize?: number;
  ports?: BotsPersonaPorts;
}

/** Device access resolves before the child loads saved identity or subscribes to hosts. */
export function BotsPersonaStatus(props: BotsPersonaStatusProps) {
  const access = useDotsAccess();
  return access === "allowed" ? <AllowedBotsPersonaStatus {...props} /> : null;
}

function AllowedBotsPersonaStatus({
  dotId,
  name,
  targets,
  active = true,
  compact = false,
  showName = true,
  showStatus = true,
  mascotSize,
  ports,
}: BotsPersonaStatusProps) {
  const retained = useRetainedPanelActive();
  const visible = useAppVisible();
  const voice = useVoiceOptional();
  const currentVoice = useRef(voice);
  currentVoice.current = voice;
  const selectedPorts = useMemo(
    () => ports ?? createBotsPersonaPorts(() => currentVoice.current),
    [ports],
  );
  const targetKey = JSON.stringify(targets);
  const model = useMemo(
    () =>
      createBotsPersonaModel(dotId, JSON.parse(targetKey) as BotsPersonaTarget[], selectedPorts),
    [dotId, targetKey, selectedPorts],
  );
  const snapshot = useSyncExternalStore(model.subscribe, model.getSnapshot, model.getSnapshot);
  useEffect(() => {
    model.setActive(active && retained && visible);
    return () => model.setActive(false);
  }, [model, active, retained, visible]);
  useEffect(() => {
    model.invalidate();
  }, [model, voice?.activeAgentId, voice?.activeServerId, voice?.isVoiceMode, voice?.phase]);
  return (
    <BotsPersonaStatusView
      dotId={dotId}
      name={name}
      snapshot={snapshot}
      compact={compact}
      showName={showName}
      showStatus={showStatus}
      mascotSize={mascotSize}
      active={active && retained && visible}
    />
  );
}

const ThemedCircleHelp = withUnistyles(CircleHelp, mutedIconColorMapping);

function ActivityStatusBadge({ label, showName }: { label: string; showName: boolean }) {
  return (
    <View
      style={[styles.statusBadge, showName ? styles.statusBadgeOverlay : styles.statusBadgeBeside]}
    >
      <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile>
        <TooltipTrigger asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            testID="bot-persona-activity-status"
            hitSlop={8}
            style={styles.statusButton}
          >
            <ThemedCircleHelp size={ICON_SIZE.sm} />
          </Pressable>
        </TooltipTrigger>
        <TooltipContent side="top" align="center" offset={8}>
          <Text style={styles.tooltipText}>{label}</Text>
        </TooltipContent>
      </Tooltip>
    </View>
  );
}

export function BotsPersonaStatusView({
  dotId,
  name,
  snapshot,
  compact = false,
  showName = true,
  showStatus = true,
  mascotSize,
  active = true,
}: {
  dotId: string;
  name: string;
  snapshot: BotsPersonaSnapshot;
  compact?: boolean;
  showName?: boolean;
  showStatus?: boolean;
  mascotSize?: number;
  active?: boolean;
}) {
  const { t } = useTranslation();
  const notChecked = snapshot.label === ACTIVITY_NOT_CHECKED_LABEL;
  const label = t(snapshot.label);
  // A pet already shows what the bot is doing by how it moves, so it needs no status text.
  const hasPet = usePet(useMascotChoice(dotId)) !== null;
  const statusTextShown = showStatus && !hasPet;
  const showContent = statusTextShown && (showName || !notChecked || snapshot.hosts.length > 1);
  return (
    <View
      testID="bot-persona-status"
      style={[styles.root, compact && styles.compact]}
      accessibilityLabel={statusTextShown || notChecked ? undefined : `${name}: ${label}`}
    >
      <View
        style={[
          styles.identity,
          notChecked && !showName && styles.badgeSpaceAfter,
          // A large centred mascot gets the same space before it, so it stays centred.
          notChecked && !showName && !compact && styles.badgeSpaceBefore,
        ]}
      >
        <BotsPersonaMascot
          dotId={dotId}
          state={snapshot.state}
          small={compact}
          size={mascotSize}
          active={active}
        />
        {notChecked && <ActivityStatusBadge label={label} showName={showName} />}
      </View>
      {showContent && (
        <View style={styles.content}>
          {showName && <Text style={styles.name}>{name}</Text>}
          {!notChecked && (
            <Text accessibilityLiveRegion="polite" style={styles.status}>
              {label}
            </Text>
          )}
          {snapshot.hosts.length > 1 &&
            snapshot.hosts.map((host) => (
              <Text key={host.hostId} style={styles.detail}>
                {host.name}: {t(host.label)}
              </Text>
            ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    maxWidth: "100%",
    minWidth: 0,
  },
  compact: { gap: theme.spacing[2] },
  identity: { position: "relative" },
  // The beside badge is absolute; reserve its width so it never covers the title next to it.
  badgeSpaceAfter: { marginRight: ICON_SIZE.sm + theme.spacing[1] + theme.spacing[0.5] * 2 },
  badgeSpaceBefore: { marginLeft: ICON_SIZE.sm + theme.spacing[1] + theme.spacing[0.5] * 2 },
  statusBadge: { position: "absolute" },
  statusBadgeBeside: {
    left: "100%",
    top: 0,
    bottom: 0,
    marginLeft: theme.spacing[1],
    justifyContent: "center",
  },
  statusBadgeOverlay: { top: -theme.spacing[1], right: -theme.spacing[1] },
  statusButton: {
    padding: theme.spacing[0.5],
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.background,
  },
  content: { minWidth: 0, flexShrink: 1, gap: theme.spacing[1] },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  status: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
  tooltipText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.4,
  },
}));
