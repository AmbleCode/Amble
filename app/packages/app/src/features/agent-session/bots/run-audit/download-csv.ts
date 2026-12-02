export const RUN_AUDIT_CSV_NAME = "chords-activity-log.csv";

/** Web only. The panel hides the control elsewhere. */
export function downloadCsv(csv: string, name = RUN_AUDIT_CSV_NAME): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
