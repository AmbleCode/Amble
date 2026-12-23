// The Call button for a Bot in the new layout, in its chat header and its panel. The call is the
// existing one (`../use-bot-call`) and its screen is the existing call panel, with mute and hang up.
// During a call the button reopens that screen and a second one ends the call.
import Phone from "lucide-react-native/icons/phone";
import PhoneOff from "lucide-react-native/icons/phone-off";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useOptionalToast } from "@/contexts/toast-api-context";
import { BotsCallPanel } from "../call-panel";
import { buttonGlyph } from "../kit/components/icon";
import { useBotsStrings } from "../kit/strings";
import type { Dot } from "../model";
import { useBotCall } from "../use-bot-call";

const CallIcon = buttonGlyph(Phone);
const EndIcon = buttonGlyph(PhoneOff);
const SNAP_POINTS = ["85%"];

export function BotCallButton({
  dot,
  serverId,
  agentId,
  label,
  variant = "ghost",
  testID,
}: {
  dot: Dot;
  serverId: string;
  /** The Bot's chat to call, or null before one has started. */
  agentId: string | null;
  /** The visible text; without it only the phone icon shows. */
  label?: string | null;
  variant?: "ghost" | "outline";
  testID: string;
}) {
  const { t } = useBotsStrings();
  const { t: appT } = useTranslation();
  const toast = useOptionalToast();
  const [open, setOpen] = useState(false);
  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  const call = useBotCall({ serverId, agentId, savedVoice: dot.voice, onStart: show });
  const { inCall, reason, start } = call;
  // The button stays pressable when a call cannot start, so a phone, which has no tooltip, is told
  // why.
  const press = useCallback(() => {
    if (inCall) show();
    else if (reason) toast?.show(appT(reason));
    else start();
  }, [inCall, reason, show, start, toast, appT]);
  const header = useMemo(() => ({ title: t("Live call") }), [t]);
  const name = dot.name.trim() || t("Specialist");
  return (
    <View style={styles.group}>
      <Button
        size="sm"
        variant={variant}
        leftIcon={CallIcon}
        onPress={press}
        accessibilityLabel={inCall ? t("Show call") : t("Call {{name}}", { name })}
        testID={testID}
      >
        {label ? (inCall ? t("Show call") : label) : null}
      </Button>
      {inCall ? (
        <Button
          size="sm"
          variant="destructive"
          leftIcon={EndIcon}
          onPress={call.end}
          accessibilityLabel={t("End call")}
          testID={`${testID}-end`}
        />
      ) : null}
      {open ? (
        <AdaptiveModalSheet
          visible
          onClose={close}
          header={header}
          desktopMaxWidth={560}
          desktopHeight="85%"
          snapPoints={SNAP_POINTS}
          testID={`${testID}-sheet`}
        >
          <BotsCallPanel dot={dot} onClose={close} />
        </AdaptiveModalSheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  group: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
}));
