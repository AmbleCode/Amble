import AsyncStorage from "@/storage/legacy-key-storage";
import { createCheckInDismissals, type CheckInDismissals } from "../check-ins/dismissals";

const TASKS_DONE_KEY = "amble-bot-tasks-done-v1";

let device: CheckInDismissals | null = null;
/** The tasks marked done on this device, kept the way hidden check-ins are. */
export function getDeviceTasksDone(): CheckInDismissals {
  device ??= createCheckInDismissals(AsyncStorage, TASKS_DONE_KEY);
  return device;
}
