import type { PluginServerContext } from "@amble/plugin/server";
import {
  applyVideoAnalysis,
  cancelVideoAnalysis,
  claimVideoAnalysis,
  completeVideoAnalysis,
  failVideoAnalysis,
  getVideoAnalysis,
  heartbeatVideoAnalysis,
  startVideoAnalysis,
} from "../../shared/actions";
import { AnalysisService } from "../analysis-service";
import type { CaptionModelStore } from "../captions-store";
import type { VideoEditorService } from "../editor-service";

export function registerAnalysisActions(
  server: Pick<PluginServerContext, "handle">,
  service: VideoEditorService,
  captions?: CaptionModelStore,
): void {
  const analysis = new AnalysisService(service, async () => {
    if (!captions) return "VIDEO_EDITOR_CAPTION_HOST_OLD";
    const status = await captions.status();
    if (status.runtime !== "ready")
      return status.runtimeReason ?? "VIDEO_EDITOR_CAPTION_RUNTIME_MISSING";
    return status.state.status === "ready" ? null : "VIDEO_EDITOR_CAPTION_MODEL_MISSING";
  });
  server.handle(startVideoAnalysis, (input, context) => analysis.start(input, context, input));
  server.handle(getVideoAnalysis, (input, context) => analysis.get(input, context, input.jobId));
  server.handle(cancelVideoAnalysis, (input, context) =>
    analysis.cancel(input, context, input.jobId),
  );
  server.handle(applyVideoAnalysis, (input, context) => analysis.apply(input, context, input));
  server.handle(claimVideoAnalysis, (input, context) =>
    analysis.claim(input, context, input.rendererId),
  );
  server.handle(heartbeatVideoAnalysis, (input, context) =>
    analysis.heartbeat(input, context, input),
  );
  server.handle(completeVideoAnalysis, (input, context) =>
    analysis.complete(input, context, input),
  );
  server.handle(failVideoAnalysis, (input, context) => analysis.fail(input, context, input));
}
