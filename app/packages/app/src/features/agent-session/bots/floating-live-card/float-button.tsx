// The Float button on a card that can be kept in the floating live card window. Adapted
// from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit):
// ios/Conduit/Cards/FloatingLiveCardOverlay.swift (RichCardFloatButton).
import { useCallback } from "react";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import PictureInPicture2 from "lucide-react-native/icons/picture-in-picture-2";
import type { GenerativeResult } from "@getpaseo/protocol/bot-generative-results";
import { PressHighlight } from "@/components/ui/press-highlight";
import { canFloatLiveCards } from "./bridge";
import { floatingLiveCardController, type FloatingLiveCardSource } from "./controller";
import { isFloatEligible } from "./model";
import { useFloatingLiveCardSnapshot } from "./use-controller";
import { useGenerativeText } from "../generative-results/frame";

const ActiveFloatIcon = withUnistyles(PictureInPicture2, (theme) => ({
  color: theme.colors.accent,
}));
const MutedFloatIcon = withUnistyles(PictureInPicture2, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

export function FloatCardButton({
  result,
  source,
}: {
  result: GenerativeResult;
  source: FloatingLiveCardSource;
}) {
  const tx = useGenerativeText();
  useFloatingLiveCardSnapshot();
  const input = { result, source };
  const floating = floatingLiveCardController.isFloating(input);
  const press = useCallback(() => {
    floatingLiveCardController.toggleFloat({ result, source });
  }, [result, source]);
  if (!isFloatEligible(result) || !canFloatLiveCards()) return null;
  const label = floating ? tx("stopFloating") : tx("floatCard");
  return (
    <PressHighlight
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: floating }}
      hitSlop={6}
      onPress={press}
      style={[styles.button, floating && styles.buttonFloating]}
      testID="bot-generative-float"
    >
      {floating ? <ActiveFloatIcon size={14} /> : <MutedFloatIcon size={14} />}
    </PressHighlight>
  );
}

const styles = StyleSheet.create((theme) => ({
  button: {
    position: "absolute",
    top: theme.spacing[4],
    right: theme.spacing[3],
    width: 26,
    height: 26,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  buttonFloating: {
    borderColor: theme.colors.borderAccent,
  },
}));
