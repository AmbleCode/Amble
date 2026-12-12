// Public entry for the request window alone: the service proxy takes it without the owner
// routes, which import the proxy back.
export { createPublicLinkWindowCounter, publicLinkAddressKey } from "../window-counter.js";
