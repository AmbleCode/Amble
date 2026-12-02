import { useEffect, useState, type ReactNode } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { formatDuration } from "@/utils/time";
import { heartbeatNextRun, type HeartbeatTimingFields } from "./model";

/** The current time, refreshed every second while `active`. */
function useNowEverySecond(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

/**
 * One background-work row line for a heartbeat: "<name> · <until next run> · <elapsed>".
 * The middle part is left out when the host did not send a next run time.
 */
export function HeartbeatSummary({
  item,
  title,
  children,
  titleStyle,
  factsStyle,
  testID,
}: {
  item: HeartbeatTimingFields;
  title: string;
  /** The row's live elapsed time. */
  children: ReactNode;
  titleStyle?: StyleProp<TextStyle>;
  factsStyle?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const { t } = useTranslation();
  const ticking = item.runInProgress !== true && Boolean(item.nextRunAt);
  const now = useNowEverySecond(ticking);
  const next = heartbeatNextRun(item, ticking ? now : Date.now());
  let nextText: string | null = null;
  if (next?.state === "running") nextText = t("heartbeatTiming.running");
  else if (next?.state === "due") nextText = t("heartbeatTiming.due");
  else if (next?.state === "next")
    nextText = t("heartbeatTiming.nextIn", { time: formatDuration(next.remainingMs) });
  return (
    <Text style={titleStyle} testID={testID}>
      {title}
      <Text style={factsStyle}>
        {" · "}
        {nextText ? `${nextText} · ` : null}
        {children}
      </Text>
    </Text>
  );
}
