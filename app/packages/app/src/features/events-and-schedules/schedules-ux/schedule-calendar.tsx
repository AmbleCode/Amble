import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import ChevronLeft from "lucide-react-native/icons/chevron-left";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import { SchedulesTable, type ScheduleRowView } from "@/components/schedules/schedules-table";
import type { AggregatedSchedule } from "@/hooks/use-schedules";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { getDeviceTimeZone } from "@/utils/device-timezone";
import { resolveScheduleTitle } from "@/utils/schedule-format";
import {
  agendaDays,
  buildMonthGrid,
  dayKeyInZone,
  shiftMonth,
  type CalendarDay,
  type CalendarEntry,
} from "./calendar-model";

interface ScheduleCalendarProps {
  /** Rows already filtered by host and search; the calendar only adds the time axis. */
  rows: ScheduleRowView[];
  onEditSchedule: (schedule: AggregatedSchedule) => void;
}

const WEEKDAY_REFERENCE_SUNDAY = Date.UTC(2026, 0, 4);
const DAY_MS = 86_400_000;
const GRID_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
]);

function resolveWeekStart(): 0 | 1 {
  try {
    const locale = new Intl.Locale(
      Intl.DateTimeFormat().resolvedOptions().locale,
    ) as Intl.Locale & {
      weekInfo?: { firstDay: number };
      getWeekInfo?: () => { firstDay: number };
    };
    const firstDay = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay;
    return firstDay === 1 ? 1 : 0;
  } catch {
    return 0;
  }
}

function dayDate(day: Pick<CalendarDay, "year" | "month" | "day">): Date {
  return new Date(Date.UTC(day.year, day.month, day.day));
}

function formatDayLong(day: Pick<CalendarDay, "year" | "month" | "day">): string {
  return dayDate(day).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatTime(ms: number, timeZone: string): string {
  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  });
}

/** "9:00 AM" in the display zone, plus the schedule's own wall time when its zone differs. */
function formatEntryTime(entry: CalendarEntry<AggregatedSchedule>, displayZone: string): string {
  const { cadence } = entry.schedule;
  const own = cadence.type === "cron" ? cadence.timezone : undefined;
  const base = formatTime(entry.at, displayZone);
  if (!own || own === displayZone) return base;
  try {
    return `${base} (${formatTime(entry.at, own)} ${own})`;
  } catch {
    return base;
  }
}

function runsLabel(t: (key: string) => string, count: number): string {
  return `${count} ${count === 1 ? t("run") : t("runs")}`;
}

/**
 * Month calendar of upcoming schedule fires. Wide layouts draw a grid, compact layouts an agenda of
 * the days that have runs. Selecting a day lists its runs with the schedule row's own edit, run,
 * pause and delete actions, so nothing here re-implements a mutation.
 */
export function ScheduleCalendar({ rows, onEditSchedule }: ScheduleCalendarProps): ReactElement {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const timeZone = useMemo(() => getDeviceTimeZone(), []);
  const weekStartsOn = useMemo(resolveWeekStart, []);
  const [now] = useState(() => Date.now());
  const todayKey = dayKeyInZone(now, timeZone);
  const [cursor, setCursor] = useState(() => ({
    year: Number(todayKey.slice(0, 4)),
    month: Number(todayKey.slice(5, 7)) - 1,
  }));
  const [selectedKey, setSelectedKey] = useState(todayKey);

  const rowByKey = useMemo(() => {
    const map = new Map<string, ScheduleRowView>();
    for (const row of rows) map.set(`${row.schedule.serverId}:${row.schedule.id}`, row);
    return map;
  }, [rows]);
  const schedules = useMemo(() => rows.map((row) => row.schedule), [rows]);
  const grid = useMemo(
    () =>
      buildMonthGrid({
        year: cursor.year,
        month: cursor.month,
        weekStartsOn,
        timeZone,
        schedules,
        now,
      }),
    [cursor.year, cursor.month, weekStartsOn, timeZone, schedules, now],
  );
  const allDays = useMemo(() => grid.weeks.flat(), [grid]);
  const selectedDay = allDays.find((day) => day.key === selectedKey) ?? null;
  const pausedCount = rows.filter((row) => row.schedule.status === "paused").length;
  const hasAnyRun = allDays.some((day) => day.entries.length > 0);

  const cellRefs = useRef(new Map<string, unknown>());
  const focusAfterMove = useRef(false);
  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    (cellRefs.current.get(selectedKey) as { focus?: () => void } | undefined)?.focus?.();
  }, [selectedKey, grid]);

  const monthLabel = new Date(Date.UTC(cursor.year, cursor.month, 1)).toLocaleDateString(
    undefined,
    { month: "long", year: "numeric", timeZone: "UTC" },
  );

  const goToMonth = useCallback((delta: number) => {
    setCursor((current) => shiftMonth(current.year, current.month, delta));
  }, []);
  const previousMonth = useCallback(() => goToMonth(-1), [goToMonth]);
  const nextMonth = useCallback(() => goToMonth(1), [goToMonth]);
  const goToday = useCallback(() => {
    setCursor({ year: Number(todayKey.slice(0, 4)), month: Number(todayKey.slice(5, 7)) - 1 });
    setSelectedKey(todayKey);
  }, [todayKey]);

  const moveSelection = useCallback(
    (key: string) => {
      const base = Date.parse(`${selectedKey}T00:00:00Z`);
      let next: number | null = null;
      if (key === "ArrowLeft") next = base - DAY_MS;
      else if (key === "ArrowRight") next = base + DAY_MS;
      else if (key === "ArrowUp") next = base - 7 * DAY_MS;
      else if (key === "ArrowDown") next = base + 7 * DAY_MS;
      else if (key === "PageUp" || key === "PageDown") {
        const date = new Date(base);
        const shifted = shiftMonth(
          date.getUTCFullYear(),
          date.getUTCMonth(),
          key === "PageUp" ? -1 : 1,
        );
        const lastDay = new Date(Date.UTC(shifted.year, shifted.month + 1, 0)).getUTCDate();
        next = Date.UTC(shifted.year, shifted.month, Math.min(date.getUTCDate(), lastDay));
      }
      if (next === null) return;
      const date = new Date(next);
      focusAfterMove.current = true;
      setSelectedKey(date.toISOString().slice(0, 10));
      setCursor({ year: date.getUTCFullYear(), month: date.getUTCMonth() });
    },
    [selectedKey],
  );
  // react-native-web forwards onKeyDown to the DOM; native has no hardware-key focus model for it.
  const keyboardProps = useMemo(
    () => ({
      onKeyDown: (event: { key: string; preventDefault: () => void }) => {
        if (!GRID_KEYS.has(event.key)) return;
        event.preventDefault();
        moveSelection(event.key);
      },
    }),
    [moveSelection],
  );

  const registerCell = useCallback((key: string, node: unknown) => {
    if (node) cellRefs.current.set(key, node);
    else cellRefs.current.delete(key);
  }, []);

  const weekdayLabels = useMemo(
    () =>
      Array.from({ length: 7 }, (_, column) => {
        const date = new Date(WEEKDAY_REFERENCE_SUNDAY + ((column + weekStartsOn) % 7) * DAY_MS);
        return {
          key: String((column + weekStartsOn) % 7),
          short: date.toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" }),
          long: date.toLocaleDateString(undefined, { weekday: "long", timeZone: "UTC" }),
        };
      }),
    [weekStartsOn],
  );

  const agenda = useMemo(() => agendaDays(grid), [grid]);

  return (
    <View style={styles.root} testID="schedule-calendar">
      <View style={styles.header}>
        <Text style={styles.monthLabel} accessibilityRole="header" testID="schedule-calendar-month">
          {monthLabel}
        </Text>
        <View style={styles.nav}>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={ChevronLeft}
            onPress={previousMonth}
            accessibilityLabel={t("Previous month")}
            testID="schedule-calendar-prev"
          />
          <Button variant="outline" size="sm" onPress={goToday} testID="schedule-calendar-today">
            {t("Today")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={ChevronRight}
            onPress={nextMonth}
            accessibilityLabel={t("Next month")}
            testID="schedule-calendar-next"
          />
        </View>
      </View>

      {compact ? (
        <ScheduleAgenda
          days={agenda}
          selectedKey={selectedKey}
          onSelect={setSelectedKey}
          rowByKey={rowByKey}
          onEditSchedule={onEditSchedule}
          timeZone={timeZone}
        />
      ) : (
        <>
          <View
            style={styles.grid}
            accessibilityRole="none"
            accessibilityLabel={monthLabel}
            {...keyboardProps}
          >
            <View style={styles.weekRow}>
              {weekdayLabels.map((label) => (
                <Text
                  key={label.key}
                  style={styles.weekday}
                  accessibilityLabel={label.long}
                  numberOfLines={1}
                >
                  {label.short}
                </Text>
              ))}
            </View>
            {grid.weeks.map((week) => (
              <View key={week[0].key} style={styles.weekRow} accessibilityRole="none">
                {week.map((day) => (
                  <DayCell
                    key={day.key}
                    day={day}
                    selected={day.key === selectedKey}
                    onSelect={setSelectedKey}
                    registerCell={registerCell}
                  />
                ))}
              </View>
            ))}
          </View>
          {selectedDay ? (
            <DayPanel
              day={selectedDay}
              rowByKey={rowByKey}
              onEditSchedule={onEditSchedule}
              timeZone={timeZone}
            />
          ) : null}
        </>
      )}

      {!hasAnyRun ? (
        <Text style={styles.note} testID="schedule-calendar-empty">
          {t("No upcoming runs this month")}
        </Text>
      ) : null}
      {grid.truncated ? (
        <Text style={styles.note} testID="schedule-calendar-truncated">
          {t("Some very frequent tasks are not listed in full")}
        </Text>
      ) : null}
      {pausedCount > 0 ? (
        <Text style={styles.note} testID="schedule-calendar-paused">
          {`${pausedCount} ${t("paused, not shown")}`}
        </Text>
      ) : null}
    </View>
  );
}

function DayCell({
  day,
  selected,
  onSelect,
  registerCell,
}: {
  day: CalendarDay<AggregatedSchedule>;
  selected: boolean;
  onSelect: (key: string) => void;
  registerCell: (key: string, node: unknown) => void;
}): ReactElement {
  const { t } = useTranslation();
  const count = day.entries.length;
  const press = useCallback(() => onSelect(day.key), [onSelect, day.key]);
  const setRef = useCallback(
    (node: unknown) => registerCell(day.key, node),
    [registerCell, day.key],
  );
  const cellStyle = useMemo(
    () => [styles.cell, !day.inMonth && styles.cellOutside, selected && styles.cellSelected],
    [day.inMonth, selected],
  );
  const state = useMemo(() => ({ selected }), [selected]);
  const names = day.entries
    .slice(0, 2)
    .map((entry) => resolveScheduleTitle(entry.schedule))
    .join(", ");
  const label = [
    formatDayLong(day),
    day.isToday ? t("Today") : null,
    count > 0 ? runsLabel(t, count) : t("No runs"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <PressHighlight
      ref={setRef}
      style={cellStyle}
      highlightStyle={styles.cellPressed}
      onPress={press}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={state}
      tabIndex={selected ? 0 : -1}
      testID={`schedule-calendar-day-${day.key}`}
    >
      <View style={styles.cellTop}>
        <Text style={[styles.dayNumber, day.isToday && styles.dayNumberToday]}>{day.day}</Text>
        {day.isToday ? <Text style={styles.todayTag}>{t("Today")}</Text> : null}
      </View>
      {count > 0 ? (
        <>
          <Text style={styles.count}>{runsLabel(t, count)}</Text>
          <Text style={styles.names} numberOfLines={2}>
            {count > 2 ? `${names}…` : names}
          </Text>
        </>
      ) : null}
    </PressHighlight>
  );
}

/** The selected day's runs, each with the schedule row's own actions. */
function DayPanel({
  day,
  rowByKey,
  onEditSchedule,
  timeZone,
}: {
  day: CalendarDay<AggregatedSchedule>;
  rowByKey: ReadonlyMap<string, ScheduleRowView>;
  onEditSchedule: (schedule: AggregatedSchedule) => void;
  timeZone: string;
}): ReactElement {
  const { t } = useTranslation();
  const groups = useMemo(() => {
    const byKey = new Map<string, CalendarEntry<AggregatedSchedule>[]>();
    for (const entry of day.entries) {
      const key = `${entry.schedule.serverId}:${entry.schedule.id}`;
      byKey.set(key, [...(byKey.get(key) ?? []), entry]);
    }
    return [...byKey.entries()];
  }, [day.entries]);

  return (
    <View style={styles.panel} testID="schedule-calendar-day-panel">
      <Text style={styles.panelTitle} accessibilityRole="header">
        {`${formatDayLong(day)} · ${day.entries.length > 0 ? runsLabel(t, day.entries.length) : t("No runs")}`}
      </Text>
      {groups.map(([key, entries]) => {
        const row = rowByKey.get(key);
        if (!row) return null;
        return (
          <View key={key} style={styles.group}>
            <Text style={styles.times}>
              {entries.map((entry) => formatEntryTime(entry, timeZone)).join(" · ")}
            </Text>
            <SchedulesTable rows={[row]} onEditSchedule={onEditSchedule} />
          </View>
        );
      })}
    </View>
  );
}

/** Compact layout: one line group per day that has runs; a day opens to its full rows. */
function ScheduleAgenda({
  days,
  selectedKey,
  onSelect,
  rowByKey,
  onEditSchedule,
  timeZone,
}: {
  days: CalendarDay<AggregatedSchedule>[];
  selectedKey: string;
  onSelect: (key: string) => void;
  rowByKey: ReadonlyMap<string, ScheduleRowView>;
  onEditSchedule: (schedule: AggregatedSchedule) => void;
  timeZone: string;
}): ReactElement {
  return (
    <View style={styles.agenda} testID="schedule-calendar-agenda">
      {days.map((day) => (
        <AgendaDay
          key={day.key}
          day={day}
          open={day.key === selectedKey}
          onSelect={onSelect}
          rowByKey={rowByKey}
          onEditSchedule={onEditSchedule}
          timeZone={timeZone}
        />
      ))}
    </View>
  );
}

function AgendaDay({
  day,
  open,
  onSelect,
  rowByKey,
  onEditSchedule,
  timeZone,
}: {
  day: CalendarDay<AggregatedSchedule>;
  open: boolean;
  onSelect: (key: string) => void;
  rowByKey: ReadonlyMap<string, ScheduleRowView>;
  onEditSchedule: (schedule: AggregatedSchedule) => void;
  timeZone: string;
}): ReactElement {
  const { t } = useTranslation();
  const toggle = useCallback(() => onSelect(open ? "" : day.key), [onSelect, open, day.key]);
  const state = useMemo(() => ({ expanded: open }), [open]);
  const summary = day.entries
    .slice(0, 3)
    .map((entry) => `${formatTime(entry.at, timeZone)} ${resolveScheduleTitle(entry.schedule)}`)
    .join(" · ");
  return (
    <View style={styles.agendaDay} testID={`schedule-calendar-agenda-${day.key}`}>
      <PressHighlight
        onPress={toggle}
        accessibilityRole="button"
        accessibilityState={state}
        accessibilityLabel={`${formatDayLong(day)}, ${runsLabel(t, day.entries.length)}`}
        style={styles.agendaHeader}
        highlightStyle={styles.cellPressed}
      >
        <Text style={styles.agendaTitle}>
          {`${formatDayLong(day)}${day.isToday ? ` · ${t("Today")}` : ""}`}
        </Text>
        <Text style={styles.count}>{runsLabel(t, day.entries.length)}</Text>
        {!open ? (
          <Text style={styles.names} numberOfLines={2}>
            {summary}
          </Text>
        ) : null}
      </PressHighlight>
      {open ? (
        <DayPanel
          day={day}
          rowByKey={rowByKey}
          onEditSchedule={onEditSchedule}
          timeZone={timeZone}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { gap: theme.spacing[3] },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  monthLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  nav: { flexDirection: "row", alignItems: "center", gap: theme.spacing[1] },
  grid: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    overflow: "hidden",
  },
  weekRow: { flexDirection: "row" },
  weekday: {
    flex: 1,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    backgroundColor: theme.colors.surface1,
  },
  cell: {
    flex: 1,
    minHeight: 92,
    minWidth: 0,
    padding: theme.spacing[2],
    gap: theme.spacing[1],
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  cellOutside: { opacity: 0.55 },
  cellSelected: {
    borderWidth: 2,
    borderColor: theme.colors.foreground,
    backgroundColor: theme.colors.surface1,
  },
  cellPressed: { backgroundColor: theme.colors.surface2 },
  cellTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  dayNumber: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  dayNumberToday: { fontWeight: theme.fontWeight.medium, textDecorationLine: "underline" },
  todayTag: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  count: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  names: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  panel: { gap: theme.spacing[2] },
  panelTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  group: { gap: theme.spacing[1] },
  times: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  agenda: { gap: theme.spacing[2] },
  agendaDay: {
    gap: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
  },
  agendaHeader: { gap: theme.spacing[1], minHeight: 44, justifyContent: "center" },
  agendaTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
