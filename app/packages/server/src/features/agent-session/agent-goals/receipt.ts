import { readGoalTurnReport, type GoalTurnReport } from "./prompt.js";

/** Retain only a possible final receipt line; ordinary text continues streaming. */
export class GoalReportStream {
  private held = "";
  private lineStart = true;
  private readonly prefix: string;

  constructor(private readonly report: GoalTurnReport) {
    this.prefix = `AMBLE_GOAL_REPORT ${report.nonce} `;
  }

  push(text: string): string {
    let visible = "";
    for (const piece of text.match(/[^\n]*\n|[^\n]+$/gu) ?? []) {
      let released = piece;
      if (this.held || this.lineStart) {
        this.held += piece;
        const candidate = this.held.trimStart();
        if (
          this.held.length <= this.prefix.length + 8200 &&
          (this.prefix.startsWith(candidate) || candidate.startsWith(this.prefix))
        )
          continue;
        released = this.held;
        this.held = "";
      }
      // Hold a finished line's break until the next line shows it is not the receipt;
      // the separator before a stripped receipt is not part of the visible reply.
      const body = released.replace(/\n+$/u, "");
      visible += body;
      this.held = released.slice(body.length);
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
