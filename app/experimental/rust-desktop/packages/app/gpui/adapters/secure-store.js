export const isAvailableAsync = async () => false;
export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = "unavailable";
async function unavailable() {
  throw new Error("Secure storage is unavailable in Amble Experimental.");
}
export { unavailable as getItemAsync, unavailable as setItemAsync, unavailable as deleteItemAsync };
