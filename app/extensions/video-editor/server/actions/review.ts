import type { PluginServerContext } from "@amble/plugin/server";
import {
  addVideoNote,
  decideVideoVersion,
  getVideoReview,
  markVideoNotesSent,
  removeVideoNote,
  resolveVideoNote,
  updateVideoNote,
} from "../../shared/actions";
import { editNote, markSent, removeNote, resolveNote } from "../../shared/review";
import type { VideoEditorService } from "../editor-service";

export function registerReviewActions(
  server: Pick<PluginServerContext, "handle">,
  service: VideoEditorService,
): void {
  server.handle(getVideoReview, (input, context) => service.getReview(input, context));
  server.handle(resolveVideoNote, (input, context) =>
    service.changeReview(input, context, (review, now) => resolveNote(review, { ...input, now })),
  );
  server.handle(addVideoNote, (input, context) => service.addVideoNote(input, context, input));
  server.handle(updateVideoNote, (input, context) =>
    service.changeReview(input, context, (review, now) => editNote(review, { ...input, now })),
  );
  server.handle(removeVideoNote, (input, context) =>
    service.changeReview(input, context, (review) => removeNote(review, input.noteId)),
  );
  server.handle(decideVideoVersion, (input, context) =>
    service.decideVideoVersion(input, context, input),
  );
  server.handle(markVideoNotesSent, (input, context) =>
    service.changeReview(input, context, (review) => markSent(review, input.notes)),
  );
}
