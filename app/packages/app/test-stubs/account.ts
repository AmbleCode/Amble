// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * An inert stand-in for the `@/features/account-billing/account` barrel: signed out, no service
 * configured, nothing to subscribe to.
 *
 * Spread it into a `vi.mock` factory and override what the test drives. Do not use
 * `importOriginal` for that module in browser tests: the barrel reaches the host runtime and
 * settings modules, which are mocked in the same file, so the factory waits on itself.
 */
export const getAccountBridge = () => undefined;
export const getAccountAccessToken = async () => null;
export const accountServiceConfiguration = () => null;
export const getAccountSessionGeneration = () => 0;
export const isAccountSessionCurrent = () => true;
export const subscribeAccountSession = () => () => undefined;
export const submitOAuthCallback = async () => undefined;
export const pairAccountHostOffer = async () => null;
export const reconcileDiscoveredHosts = () => [];
export const describePairingFailure = () => "";
export const resolveAccountHostRepairOffer = async () => null;
