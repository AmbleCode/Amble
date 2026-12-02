/**
 * Entry point for the app shell only. Mounting the notice host also registers the live
 * account and host sources, which pull in the account and host runtime; views that report
 * a viewing failure import the lighter `index.ts` instead.
 */
export { RemoteViewingNoticeHost } from "./notice-host";
