import { useMemo, type ReactElement } from "react";
import {
  SelectField,
  type SelectFieldDisplay,
  type SelectFieldOption,
} from "@/components/ui/select-field";
import type { ControlSize } from "@/components/ui/control-geometry";
import { useSchedules } from "@/hooks/use-schedules";
import { useSessionStore } from "@/stores/session-store";

const NONE = "none";
const NO_SCHEDULES: never[] = [];

/** Picks the schedule whose last result is added to this one's prompt at each run. */
export function ScheduleContextFromField({
  serverId,
  scheduleId,
  value,
  onChange,
  size,
}: {
  serverId: string | null;
  scheduleId: string | null;
  value: string;
  onChange: (value: string) => void;
  size: ControlSize;
}): ReactElement | null {
  const supported = useSessionStore(
    (state) =>
      serverId !== null &&
      state.sessions[serverId]?.serverInfo?.features?.scheduleContextFrom === true,
  );
  const { loadState } = useSchedules();
  const schedules = loadState.status === "loaded" ? loadState.data : NO_SCHEDULES;
  const options = useMemo<SelectFieldOption<string>[]>(
    () => [
      { id: NONE, value: NONE, label: "Nothing" },
      ...schedules
        .filter((schedule) => schedule.serverId === serverId && schedule.id !== scheduleId)
        .map((schedule) => ({
          id: schedule.id,
          value: schedule.id,
          label: schedule.name || schedule.prompt.split("\n", 1)[0] || schedule.id,
        })),
    ],
    [schedules, serverId, scheduleId],
  );
  const display = useMemo<SelectFieldDisplay>(() => {
    if (!value) return { label: "Nothing" };
    return { label: options.find((option) => option.value === value)?.label ?? "Deleted task" };
  }, [options, value]);
  const handleChange = useMemo(
    () => (next: string) => onChange(next === NONE ? "" : next),
    [onChange],
  );
  if (!supported || (options.length < 2 && !value)) return null;
  return (
    <SelectField
      label="Start from the result of"
      value={value || NONE}
      selectedDisplay={display}
      options={options}
      onChange={handleChange}
      placeholder="Nothing"
      emptyText="No other tasks"
      hint="Each run also gets that task's latest result."
      searchable={options.length > 6}
      searchPlaceholder="Search tasks..."
      title="Start from the result of"
      size={size}
      triggerTestID="schedule-context-from-trigger"
    />
  );
}
