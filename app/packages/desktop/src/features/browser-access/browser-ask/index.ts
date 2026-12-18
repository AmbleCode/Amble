// The right-click questions about a page. Adapted from hermes-conduit-desktop (pageMenuTemplate in
// src/main/editMenu.ts), commit cc86cae54b124c5a0247ee65d67c8853e690e04e, Copyright (c) 2026 Eric, MIT.
// See legal/licenses/hermes-conduit-desktop-cc86cae-MIT.txt. Changed: one question per thing clicked,
// sent to the app window as an attachment for the message being written.
import type { MenuItemConstructorOptions } from "electron";

export const BROWSER_ASK_EVENT = "paseo:event:browser-ask";
const MAX_SELECTION_CHARS = 2000;
const MAX_ADDRESS_CHARS = 2048;

export interface BrowserAsk {
  browserId: string;
  url: string;
  title: string;
  selection?: string;
  link?: string;
  image?: string;
}

export interface BrowserAskClick {
  selectionText: string;
  linkURL: string;
  mediaType: string;
  srcURL: string;
}

// A picture or link drawn from data in the page has no address worth sending.
const address = (value: string): string =>
  /^https?:\/\//i.test(value) ? value.slice(0, MAX_ADDRESS_CHARS) : "";

/** What was clicked: the selected words, else the picture, else the link, else the page. */
export function buildBrowserAskMenuItems(input: {
  click: BrowserAskClick;
  page: { browserId: string; url: string; title: string };
  send(ask: BrowserAsk): void;
}): MenuItemConstructorOptions[] {
  const { click, page, send } = input;
  const selection = click.selectionText.trim().slice(0, MAX_SELECTION_CHARS);
  const image = click.mediaType === "image" ? address(click.srcURL) : "";
  const link = address(click.linkURL);
  const item = (label: string, about: Partial<BrowserAsk>): MenuItemConstructorOptions[] => [
    { label, click: () => send({ ...page, ...about }) },
  ];
  if (selection) return item("Ask About This", { selection });
  if (image) return item("Ask About This Picture", { image });
  if (link) return item("Ask About This Link", { link });
  return item("Ask About This Page", {});
}
