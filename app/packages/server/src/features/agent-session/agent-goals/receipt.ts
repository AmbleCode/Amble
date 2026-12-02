import { readGoalTurnReport, type GoalTurnReport } from "./prompt.js";

/** Retain only a possible final receipt line; ordinary text continues streaming. */
export class GoalReportStream {
  private held = "";
  private lineStart = true;
  private readonly prefix: string;

  constructor(private readonly report: GoalTurnReport) {
    this.prefix = `LYRE_GOAL_REPORT ${report.nonce} `;
  }

  push(text: string): string {
    let visible = "";
    for (const piece of text.match(/[^\n]*\n|[^\n]+$/gu) ?? []) {
      if (this.held || this.lineStart) {
        this.held += piece;
        const candidate = this.held.trimStart();
        if (
          this.held.length <= this.prefix.length + 8200 &&
          (this.prefix.startsWith(candidate) || candidate.startsWith(this.prefix))
        )
          continue;
        visible += this.held;
        this.held = "";
      } else visible += piece;
      this.lineStart = piece.endsWith("\n");
    }
    return visible;
  }

  finish() {
    const result = readGoalTurnReport(this.held, this.report);
    const visible = result ? "" : this.held;
    this.held = "";
    this.lineStart = true;
    return { result, visible };
  }
}
