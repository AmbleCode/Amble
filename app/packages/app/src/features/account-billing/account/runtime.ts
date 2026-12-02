import { getDesktopHost } from "@/desktop/host";
export const getAccountBridge = () => getDesktopHost()?.account;
export const supportsAccountProviders = true;
export const supportsAppleSignIn = true;
// Native purchase authority is never available through the desktop adapter.
export const getAccountSessionGeneration = () => 0;
export const isAccountSessionCurrent = (_userId: string, _generation: number) => false;
export async function getAccountAccessToken(): Promise<string | null> {
  return null;
}
export function accountServiceConfiguration(): { url: string; key: string } | null {
  return null;
}
