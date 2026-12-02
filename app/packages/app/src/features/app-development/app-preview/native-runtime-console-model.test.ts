import { expect, test } from "vitest";
import {
  filterNativeRuntimeRecords,
  NATIVE_RUNTIME_MESSAGES,
  type NativeRuntimeRecord,
} from "./native-runtime-console-model";
test("search and filters operate only on fixed summaries and admitted source positions", () => {
  const records: NativeRuntimeRecord[] = [
    {
      sequence: 1,
      observedAt: 1,
      source: "flutter",
      level: "error",
      code: "APP_TYPE_ERROR",
      occurrences: 1,
      location: { path: "lib/main.dart", line: 4 },
    },
    {
      sequence: 2,
      observedAt: 2,
      source: "android-logcat",
      level: "warning",
      code: "APP_WARNING",
      occurrences: 2,
    },
  ];
  expect(filterNativeRuntimeRecords(records, "main.dart", "all", "all")).toEqual([records[0]]);
  expect(filterNativeRuntimeRecords(records, "", "warning", "android-logcat")).toEqual([
    records[1],
  ]);
  expect(filterNativeRuntimeRecords(records, "private runtime text", "all", "all")).toEqual([]);
  expect(NATIVE_RUNTIME_MESSAGES.APP_TYPE_ERROR).toContain("type error");
});
