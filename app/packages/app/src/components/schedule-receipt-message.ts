/**
 * Scheduled-run receipts are saved in the conversation with ISO timestamps and a machine marker,
 * so the stored text stays stable for matching. This turns them into what a person reads: the
 * device's own date and time style, a spoken duration, and no marker.
 */
const ISO = String.raw`\d{4}-\d{2}-\d{2}T[\d:.]+Z`;
const MARKER = String.raw`\s*\[schedule-run:[^\]]*\]\s*$`;
const FINISHED = new RegExp(
  String.raw`^Scheduled run (succeeded|failed|interrupted by host restart) (${ISO}); started (${ISO}); duration (\d+)s\.\s*(.*?)${MARKER}`,
  "s",
);
const RECORDED = new RegExp(
  String.raw`^Scheduled run recorded (${ISO}); due (${ISO})\.\s*(.*?)${MARKER}`,
  "s",
);

export interface ReceiptFormatters {
  dateTime: (date: Date) => string;
  time: (date: Date) => string;
  /** Calendar day in the viewer's timezone; equal keys mean the same day. */
  day: (date: Date) => string;
}

const defaultFormatters: ReceiptFormatters = {
  dateTime: (date) => date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
  time: (date) => date.toLocaleTimeString(undefined, { timeStyle: "short" }),
  day: (date) => date.toDateString(),
};

export function formatReceiptDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  const minuteText = `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return rest === 0 ? minuteText : `${minuteText} ${rest} second${rest === 1 ? "" : "s"}`;
}

export function presentNotificationMessage(
  message: string,
  formatters: ReceiptFormatters = defaultFormatters,
): string {
  const finished = FINISHED.exec(message);
  if (finished) {
    const [, outcome, endedIso, startedIso, seconds, rest] = finished;
    const ended = new Date(endedIso);
    const started = new Date(startedIso);
    if (Number.isNaN(ended.getTime()) || Number.isNaN(started.getTime())) return message;
    const startText =
      formatters.day(started) === formatters.day(ended)
        ? formatters.time(started)
        : formatters.dateTime(started);
    return `Scheduled run ${outcome} ${formatters.dateTime(ended)}. Started ${startText}, took ${formatReceiptDuration(Number(seconds))}. ${rest}`.trim();
  }
  const recorded = RECORDED.exec(message);
  if (recorded) {
    const [, startedIso, dueIso, rest] = recorded;
    const started = new Date(startedIso);
    const due = new Date(dueIso);
    if (Number.isNaN(started.getTime()) || Number.isNaN(due.getTime())) return message;
    return `Scheduled run started ${formatters.dateTime(started)}, due ${formatters.dateTime(due)}. ${rest}`.trim();
  }
  return message;
}
