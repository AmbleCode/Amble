import { Text, View } from "react-native";
import { describeDeviceRestore, type DeviceRestoreRun } from "./restore";

/**
 * Bounded status for a restoration run. It renders the copy from
 * `describeDeviceRestore`, which repeats only diagnostic codes, host counts and
 * reasons. It never lists hosts itself: the account feature's directory view is
 * the one host list.
 */
export function DeviceRestoreNotice({
  run,
  restoring,
}: {
  run: DeviceRestoreRun | null;
  restoring: boolean;
}) {
  if (restoring && !run) {
    return <Text accessibilityLiveRegion="polite">Restoring your account computers…</Text>;
  }
  if (!run) return null;
  const notice = describeDeviceRestore(run);
  return (
    <View testID="device-restore-notice">
      <Text accessibilityLiveRegion="polite">{notice.message}</Text>
      {notice.code ? <Text>{notice.code}</Text> : null}
    </View>
  );
}
