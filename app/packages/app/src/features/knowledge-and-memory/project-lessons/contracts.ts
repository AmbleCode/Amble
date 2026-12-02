/** Pure public provenance contract; portable records remain inert until destination Memory review. */
export interface LessonEvidence {
  id: string;
  projectId: string;
  conversationId: string | null;
  provider: string | null;
  messageId: string | null;
  revision: string;
  sourceRevision: string | null;
  resultRevision: string | null;
  kind: "user-correction" | "assistant-message" | "verification";
}
export interface ProjectLesson {
  id: string;
  projectId: string;
  revision: number;
  title: string;
  text: string;
  applicability: string;
  evidence: LessonEvidence[];
  status: "proposed" | "reviewed" | "rejected" | "superseded" | "withdrawn";
  createdAt: string;
  reviewedAt: string | null;
  decisionId: string | null;
  decisionRevision: string | null;
  conflicts: string[];
  supersedes: string | null;
  supersededBy: string | null;
}
export interface ProjectLessonView extends ProjectLesson {
  freshness: "current" | "stale";
  suggestedDecisionId: string | null;
  currentConflicts: string[];
}
export type ProjectLessonsRequest =
  | { action: "list" }
  | {
      action: "propose";
      title: string;
      text: string;
      applicability: string;
      evidence: LessonEvidence[];
    }
  | {
      action: "review";
      id: string;
      expectedRevision: number;
      outcome: "accept" | "reject";
      acknowledgedConflicts: string[];
      supersedes?: string;
    }
  | { action: "withdraw"; id: string; expectedRevision: number }
  | { action: "recall"; ids: string[] };
export type ProjectLessonsResult =
  | { type: "lessons"; lessons: ProjectLessonView[]; memoryEnabled: boolean }
  | { type: "proposed"; lesson: ProjectLesson; suggestedDecisionId: string | null }
  | { type: "reviewed" | "withdrawn"; lesson: ProjectLesson }
  | { type: "recall"; lessons: ProjectLesson[]; text: string };
export interface ProjectLessonsPort {
  execute(input: ProjectLessonsRequest): Promise<ProjectLessonsResult>;
}
