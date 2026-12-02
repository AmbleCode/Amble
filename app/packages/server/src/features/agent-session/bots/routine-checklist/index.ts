import { checklistNotice, openParts, routineParts } from "./routine-checklist.js";

export { checklistNotice, MOST_PARTS, openParts, routineParts } from "./routine-checklist.js";
export type { OpenPart } from "./routine-checklist.js";

export interface RoutineChecklist {
  /** Added under the instruction for this run only; the saved schedule is not changed. */
  notice: string;
  /** The run's saved output, naming any part the Bot's answer left open. */
  report(output: string | null): string | null;
}

/** The checklist for an instruction written as a list of parts, or null. */
export function routineChecklist(instruction: string): RoutineChecklist | null {
  const parts = routineParts(instruction);
  if (parts.length === 0) return null;
  return {
    notice: checklistNotice(parts),
    report(output) {
      const open = openParts(parts, output ?? "");
      if (open.length === 0) return output;
      const listed = open.map((part) => `${part.number}. ${part.text}`).join("; ");
      const note = `Checklist: ${open.length} of ${parts.length} parts were not closed: ${listed}`;
      return output ? `${note}\n\n${output}` : note;
    },
  };
}
