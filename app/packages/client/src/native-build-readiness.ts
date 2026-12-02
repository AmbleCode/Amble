import {
  NativeBuildReadinessInspectRequestSchema,
  NativeBuildReadinessCancelRequestSchema,
  NativeBuildReadinessInspectResponseSchema,
  NativeBuildReadinessCancelResponseSchema,
  sameNativeBuildReadinessBinding,
  nativeBuildReadinessAggregate,
  type NativeBuildReadinessRequest,
  type NativeBuildReadinessResult,
} from "@getpaseo/protocol/native-build-readiness";

type Input = NativeBuildReadinessRequest extends infer R
  ? R extends NativeBuildReadinessRequest
    ? Omit<R, "type" | "requestId">
    : never
  : never;
export interface NativeBuildReadinessClientOptions {
  supported(): boolean;
  request(
    input:
      | Omit<
          Extract<NativeBuildReadinessRequest, { type: "native.build.readiness.inspect.request" }>,
          "requestId"
        >
      | Omit<
          Extract<NativeBuildReadinessRequest, { type: "native.build.readiness.cancel.request" }>,
          "requestId"
        >,
  ): Promise<unknown>;
}
export interface NativeBuildReadinessClient {
  inspect(input: Extract<Input, { sourceReceipt: unknown }>): Promise<NativeBuildReadinessResult>;
  cancel(input: Omit<Input, "sourceReceipt">): Promise<NativeBuildReadinessResult>;
}
export function createNativeBuildReadinessClient(
  options: NativeBuildReadinessClientOptions,
): NativeBuildReadinessClient {
  async function send(input: Input, cancel: boolean): Promise<NativeBuildReadinessResult> {
    if (!options.supported()) throw new Error("NATIVE_BUILD_READINESS_UNSUPPORTED");
    const schema = cancel
      ? NativeBuildReadinessCancelRequestSchema
      : NativeBuildReadinessInspectRequestSchema;
    const parsed = schema.parse({
      ...input,
      type: cancel
        ? "native.build.readiness.cancel.request"
        : "native.build.readiness.inspect.request",
      requestId: "client-validation",
    });
    const { requestId: _requestId, ...message } = parsed;
    const response = await options.request(message);
    const decoded = (
      cancel ? NativeBuildReadinessCancelResponseSchema : NativeBuildReadinessInspectResponseSchema
    ).shape.payload.safeParse(response);
    if (
      !decoded.success ||
      decoded.data.workspaceId !== input.workspaceId ||
      decoded.data.result.inspectionId !== input.inspectionId
    )
      throw new Error("NATIVE_BUILD_READINESS_INVALID");
    const result = decoded.data.result;
    if (
      result.kind === "report" &&
      (cancel ||
        !sameNativeBuildReadinessBinding(input.binding, result.binding) ||
        result.status !== nativeBuildReadinessAggregate(result.requirements) ||
        new Set(result.requirements.map((item) => item.id)).size !== result.requirements.length)
    )
      throw new Error("NATIVE_BUILD_READINESS_INVALID");
    return result;
  }
  return { inspect: (input) => send(input, false), cancel: (input) => send(input, true) };
}
