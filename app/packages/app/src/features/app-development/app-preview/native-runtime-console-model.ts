import type { NativeRuntimeConsole } from "@getpaseo/protocol/native-preview-control";
export type NativeRuntimeRecord = NativeRuntimeConsole["records"][number];
export const NATIVE_RUNTIME_MESSAGES: Record<NativeRuntimeRecord["code"], string> = {
  APP_LOG: "App output observed; text is private.",
  APP_WARNING: "The app reported a warning.",
  APP_ERROR: "The app reported an error.",
  APP_TYPE_ERROR: "The app reported a type error.",
  APP_REFERENCE_ERROR: "The app referenced an unavailable declaration.",
  APP_RANGE_ERROR: "The app reported an out-of-range value.",
  APP_ASSERTION_FAILED: "An app assertion failed.",
  APP_UNHANDLED_EXCEPTION: "The app reported an unhandled exception.",
  APP_NETWORK_FAILED: "An app network request failed.",
  APP_RENDER_FAILED: "The app reported a rendering error.",
};
export function filterNativeRuntimeRecords(
  records: readonly NativeRuntimeRecord[],
  query: string,
  level: string,
  source: string,
) {
  const search = query.trim().toLocaleLowerCase();
  return records.filter(
    (entry) =>
      (level === "all" || entry.level === level) &&
      (source === "all" || entry.source === source) &&
      (!search ||
        `${NATIVE_RUNTIME_MESSAGES[entry.code]} ${entry.location?.path ?? ""} ${entry.level} ${entry.source}`
          .toLocaleLowerCase()
          .includes(search)),
  );
}
