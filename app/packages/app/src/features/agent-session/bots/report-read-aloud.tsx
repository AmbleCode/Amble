// Read aloud for an opened report, with the same speech engine as chat replies. A failure
// is shown by the provider. Adapted from ReportReadButton in Hermes Conduit desktop
// (MIT, Copyright (c) 2026 Eric).
import { useCallback, useEffect, useRef } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import Square from "lucide-react-native/icons/square";
import Volume2 from "lucide-react-native/icons/volume-2";
import type { BotReport } from "@getpaseo/protocol/bot-knowledge";
import { Button } from "@/components/ui/button";
import { useReplySpeechOptional } from "@/features/voice/reply-speech";

export function ReportReadAloud({ report }: { report: BotReport }) {
  const { t } = useTranslation();
  const speech = useReplySpeechOptional();
  const id = `report:${report.id}`;
  const press = useCallback(
    () => speech?.toggle(id, `${report.title}.\n\n${report.body}`),
    [id, report.body, report.title, speech],
  );
  // Closing the report stops it: the button that would stop it is gone.
  const stop = useRef(speech?.stopIfSpeaking);
  stop.current = speech?.stopIfSpeaking;
  useEffect(() => () => stop.current?.(id), [id]);
  // A device with no speech engine gets no button.
  if (!speech) return null;
  const speaking = speech.speakingId === id;
  return (
    <View>
      <Button
        size="sm"
        variant="ghost"
        leftIcon={speaking ? Square : Volume2}
        onPress={press}
        testID={`report-read-${report.id}`}
      >
        {speaking ? t("Stop") : t("Read aloud")}
      </Button>
    </View>
  );
}
