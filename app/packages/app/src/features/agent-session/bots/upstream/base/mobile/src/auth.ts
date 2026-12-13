// Stands in for sign-in: the person is the Owner of the connected computer; there is no token.
export {
  authClient,
  openInSystemBrowser,
  renewHostedSignIn,
  serverUrl,
  signIn,
  type Session,
  type SignedInPerson,
} from "@/features/agent-session/bots/seams/auth";
