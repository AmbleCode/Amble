import { useTranslation } from "react-i18next";
import { SettingsSwitch } from "@/components/settings";
import { useReplySpeedStore } from "./store";

/** Settings > Chat > Show reply speed. Changes only what this device draws. */
export function ReplySpeedSetting() {
  const { t } = useTranslation();
  const shown = useReplySpeedStore((state) => state.shown);
  const setShown = useReplySpeedStore((state) => state.setShown);
  return (
    <SettingsSwitch
      testID="chat-reply-speed"
      label={t("replySpeed.setting")}
      hint={t("replySpeed.hint")}
      value={shown}
      onValueChange={setShown}
    />
  );
}
