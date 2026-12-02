import {
  NativeArtifactExportActionSchema,
  NativeArtifactExportResponseSchema,
  type NativeArtifactExportAction,
  type NativeArtifactExportRequest,
  type NativeArtifactExportResult,
} from "@getpaseo/protocol/native-artifact-export";

export interface NativeArtifactExportClient {
  request(input: {
    workspaceId: string;
    action: NativeArtifactExportAction;
  }): Promise<NativeArtifactExportResult>;
}
export function createNativeArtifactExportClient(options: {
  supported(): boolean;
  request(input: Omit<NativeArtifactExportRequest, "requestId">): Promise<unknown>;
}): NativeArtifactExportClient {
  return {
    async request(input) {
      if (!options.supported()) throw new Error("NATIVE_EXPORT_UNAVAILABLE");
      const action = NativeArtifactExportActionSchema.parse(input.action);
      const response = NativeArtifactExportResponseSchema.shape.payload.parse(
        await options.request({
          type: "native.artifact.export.request",
          workspaceId: input.workspaceId,
          action,
        }),
      );
      if (response.workspaceId !== input.workspaceId) throw new Error("NATIVE_EXPORT_INVALID");
      const result = response.result;
      if ("operationId" in action) {
        let returned = action.operationId;
        if (result.kind === "status") returned = result.job.operationId;
        else if ("operationId" in result) returned = result.operationId;
        if (returned !== action.operationId) throw new Error("NATIVE_EXPORT_INVALID");
      }
      if (
        "artifactId" in action &&
        "artifactId" in result &&
        result.artifactId !== action.artifactId
      )
        throw new Error("NATIVE_EXPORT_INVALID");
      if (
        action.kind === "inspect" &&
        result.kind === "reviewed" &&
        (result.inspection.method !== action.method ||
          result.inspection.scope.nativeTargetId !== action.targetId ||
          result.inspection.sourceDigest !== action.sourceReceipt.digest ||
          JSON.stringify(result.inspection.scope.target) !==
            JSON.stringify(action.sourceReceipt.target))
      )
        throw new Error("NATIVE_EXPORT_INVALID");
      return result;
    },
  };
}
