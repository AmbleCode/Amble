import type { TFunction } from "i18next";

export const ANDROID_LISTING_URL =
  "https://play.google.com/store/apps/details?id=net.lyrestudio.lyre";
export const IOS_RATING_URL = "https://apps.apple.com/app/id6811506229?action=write-review";
const RATING_DESTINATIONS = {
  android: { storeName: "Google Play", url: ANDROID_LISTING_URL },
  ios: { storeName: "App Store", url: IOS_RATING_URL },
} as const;

export function productRatingDestination(platform: string) {
  if (platform === "android") return RATING_DESTINATIONS.android;
  if (platform === "ios") return RATING_DESTINATIONS.ios;
  return null;
}
export const PRODUCT_HELP_SEARCH_ROWS = [
  ["productHelp.faq", "product-help-toggle"],
  ["productHelp.walkthrough", "product-walkthrough-open"],
  ["productHelp.share", "product-share"],
  ["productHelp.copySearch", "product-share"],
] as const;

export interface GuideContext {
  computerName?: string;
  connected: boolean;
  canChangeProjects: boolean;
}

function instruction(
  context: GuideContext,
  developer: string,
  viewer: string,
  offline: string,
): string {
  if (!context.connected) return offline;
  return context.canChangeProjects ? developer : viewer;
}

export function guideSteps(context: GuideContext, t: TFunction) {
  let connectionText = t("productHelp.connectDefault");
  if (context.connected) {
    connectionText = t(
      context.canChangeProjects ? "productHelp.connectDeveloper" : "productHelp.connectViewer",
      { computer: context.computerName ?? t("productHelp.selectedComputer") },
    );
  } else if (context.computerName) {
    connectionText = t("productHelp.connectOffline", { computer: context.computerName });
  }
  return [
    {
      title: t("productHelp.connectTitle"),
      text: connectionText,
    },
    {
      title: t("productHelp.projectTitle"),
      text: instruction(
        context,
        t("productHelp.projectDeveloper"),
        t("productHelp.projectViewer"),
        t("productHelp.projectOffline"),
      ),
    },
    {
      title: t("productHelp.chatTitle"),
      text: instruction(
        context,
        t("productHelp.chatDeveloper"),
        t("productHelp.chatViewer"),
        t("productHelp.chatOffline"),
      ),
    },
    {
      title: t("productHelp.previewTitle"),
      text: instruction(
        context,
        t("productHelp.previewDeveloper"),
        t("productHelp.previewViewer"),
        t("productHelp.previewOffline"),
      ),
    },
    {
      title: t("productHelp.shareAppTitle"),
      text: instruction(
        context,
        t("productHelp.shareAppDeveloper"),
        t("productHelp.shareAppViewer"),
        t("productHelp.shareAppOffline"),
      ),
    },
  ];
}

export function walkthroughExplanations(context: GuideContext, t: TFunction) {
  return [
    {
      title: t("productHelp.overviewTitle"),
      text: t("productHelp.overviewText"),
    },
    ...guideSteps(context, t),
  ];
}

export interface ProductSharePorts {
  share: () => Promise<"opened" | "cancelled" | "unavailable">;
  copy: () => Promise<void>;
  rate: () => Promise<void>;
  feedback: () => Promise<void>;
}

export type ProductShareStatus =
  | "productHelp.sharingCancelled"
  | "productHelp.sharingUnavailable"
  | "productHelp.sharingOpened"
  | "productHelp.sharingFailed";

export async function shareProduct(ports: ProductSharePorts): Promise<ProductShareStatus> {
  try {
    const result = await ports.share();
    if (result === "cancelled") return "productHelp.sharingCancelled";
    if (result === "unavailable") return "productHelp.sharingUnavailable";
    return "productHelp.sharingOpened";
  } catch (error) {
    if (error && typeof error === "object" && "name" in error && error.name === "AbortError") {
      return "productHelp.sharingCancelled";
    }
    return "productHelp.sharingFailed";
  }
}
