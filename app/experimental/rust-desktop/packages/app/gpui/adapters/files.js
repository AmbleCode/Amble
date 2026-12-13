export const isAvailableAsync = async () => false;
export const PermissionStatus = {
  DENIED: "denied",
  UNDETERMINED: "undetermined",
  GRANTED: "granted",
};
const denied = Object.freeze({ status: "denied", granted: false, canAskAgain: false });
export const requestMediaLibraryPermissionsAsync = async () => denied;
export const useMediaLibraryPermissions = () => [denied, requestMediaLibraryPermissionsAsync];
export const getPendingResultAsync = async () => null;
export const cacheDirectory = null;
export const documentDirectory = null;
export const Paths = { cache: null, document: null };
export const EncodingType = { Base64: "base64", UTF8: "utf8" };
function unavailable() {
  throw new Error("File access is unavailable in Amble Experimental.");
}
async function rejectAccess() {
  unavailable();
}
export {
  unavailable as File,
  unavailable as Directory,
  unavailable as createDownloadResumable,
  rejectAccess as shareAsync,
  rejectAccess as launchImageLibraryAsync,
  rejectAccess as getDocumentAsync,
  rejectAccess as getInfoAsync,
  rejectAccess as makeDirectoryAsync,
  rejectAccess as copyAsync,
  rejectAccess as moveAsync,
  rejectAccess as readAsStringAsync,
  rejectAccess as writeAsStringAsync,
  rejectAccess as deleteAsync,
  rejectAccess as readDirectoryAsync,
};
