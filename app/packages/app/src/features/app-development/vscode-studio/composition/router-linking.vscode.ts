import * as expoLinking from "expo-router/build/getLinkingConfig";

export const getNavigationConfig = expoLinking.getNavigationConfig;

/** Studio's native bridge owns invitations/account returns; DOM messages are not URLs. */
export const getLinkingConfig: typeof expoLinking.getLinkingConfig = (...args) => ({
  ...expoLinking.getLinkingConfig(...args),
  subscribe: () => () => {},
});
