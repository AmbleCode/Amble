// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const DENIED_NOTIFICATION_PERMISSION = {
  canAskAgain: false,
  expires: "never",
  granted: false,
  status: "denied",
} as const;

export const PermissionStatus = {
  DENIED: "denied",
  GRANTED: "granted",
  UNDETERMINED: "undetermined",
} as const;

export const AndroidImportance = { LOW: 4, DEFAULT: 3 } as const;

export async function getPermissionsAsync() {
  return DENIED_NOTIFICATION_PERMISSION;
}

export async function requestPermissionsAsync() {
  return DENIED_NOTIFICATION_PERMISSION;
}

export async function getExpoPushTokenAsync() {
  return { data: "" };
}

export async function setNotificationChannelAsync() {
  return null;
}

export async function setNotificationCategoryAsync() {
  return null;
}
export function setNotificationHandler(): void {}

export function addNotificationResponseReceivedListener() {
  return { remove() {} };
}

export async function getLastNotificationResponseAsync() {
  return null;
}
export function getLastNotificationResponse() {
  return null;
}
export function clearLastNotificationResponse(): void {}
// F-Droid builds have no notifications, so there is no icon number to set or read.
export async function setBadgeCountAsync() {
  return false;
}
export async function getPresentedNotificationsAsync() {
  return [];
}
export async function dismissNotificationAsync() {}
export async function scheduleNotificationAsync() {
  return "";
}
export function addNotificationReceivedListener() {
  return { remove() {} };
}
