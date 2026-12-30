import type { ScheduleRunPushOutcome } from "@getpaseo/protocol/schedule/types";
import { pushOutcomeText } from "../../utility-pages/push-outcome";
import { useBotsStrings } from "../strings";
import { Text } from ".";

/** Whether a routine run's notification went out, and why not, where the computer kept that. */
export function RunNotification({ run }: { run: { pushOutcome?: ScheduleRunPushOutcome } }) {
  const { t } = useBotsStrings();
  if (!run.pushOutcome) return null;
  return (
    <Text variant="caption" tone="muted">
      {pushOutcomeText(t, run.pushOutcome)}
    </Text>
  );
}
