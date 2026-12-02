import { getDesktopHost } from "@/desktop/host";

// SDK presence is independent of sign-in and service deployment readiness.
export const supportsPeopleClient =
  !getDesktopHost() || typeof getDesktopHost()?.account?.teamsPeople === "function";
