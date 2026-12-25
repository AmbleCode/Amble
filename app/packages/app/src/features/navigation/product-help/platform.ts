import { Platform, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  AMBLE_COMMUNITY_URL,
  AMBLE_WEBSITE_URL,
  withReferralCode,
} from "@/features/navigation/branding/index";
import { productRatingDestination, type ProductSharePorts } from "./model";

export function createProductSharePorts(
  message: string,
  referralCode?: string | null,
): ProductSharePorts {
  const url = withReferralCode(AMBLE_WEBSITE_URL, referralCode);
  const rating = productRatingDestination(Platform.OS);
  return {
    share: async () => {
      if (Platform.OS === "web") {
        if (typeof navigator.share !== "function") return "unavailable";
        await navigator.share({ title: "Amble", text: message, url });
        return "opened";
      }
      const result = await Share.share({
        title: "Amble",
        message: `${message}\n${url}`,
      });
      return result.action === Share.dismissedAction ? "cancelled" : "opened";
    },
    copy: async () => {
      const copied = await Clipboard.setStringAsync(`${message}\n${url}`);
      if (copied === false) throw new Error("AMBLE_PRODUCT_COPY_FAILED");
    },
    rate: async () => {
      if (!rating) throw new Error("AMBLE_PRODUCT_RATE_UNAVAILABLE");
      await openExternalUrl(rating.url);
    },
    feedback: async () => {
      await openExternalUrl(AMBLE_COMMUNITY_URL);
    },
  };
}
