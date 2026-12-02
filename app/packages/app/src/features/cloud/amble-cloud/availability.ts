import { isWeb } from "@/constants/platform";

/**
 * The Cloud management surface (computers, their lifecycle, environments, bring your own
 * cloud) is available on every platform, so a phone can start, stop and open the computers
 * the account already has. This is the one gate every Cloud entry point reads.
 */
export function isAmbleCloudAvailable(): boolean {
  return true;
}

/**
 * Buying or managing the Cloud subscription stays on web and desktop. The iOS and Android apps
 * sell digital goods only through the platform store, so they carry no Cloud purchase UI, price
 * or call to buy elsewhere; they show what the account already has.
 */
export function isAmbleCloudPurchaseAvailable(web: boolean = isWeb): boolean {
  return web;
}
