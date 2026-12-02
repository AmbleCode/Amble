import { Alert, I18nManager } from "react-native";
import type { SupportedLocale } from "./locales";
import { applyLayoutDirection, type LayoutDirectionResult } from "./rtl-policy";

let notifiedDirection: boolean | null = null;

// No translation key is available for this prompt (resource files are not changed
// here), so it carries both languages: the user may be leaving or entering Arabic.
const RELOAD_NOTICE = {
  title: "Restart required / إعادة التشغيل مطلوبة",
  message:
    "Close and reopen Amble to apply the new text direction. Your work and drafts are kept.\n" +
    "أغلق Amble وأعد فتحه لتطبيق اتجاه النص الجديد. يتم الاحتفاظ بعملك ومسوداتك.",
};

export function syncNativeLayoutDirection(locale: SupportedLocale): LayoutDirectionResult {
  const result = applyLayoutDirection(locale, I18nManager);
  if (result.reloadRequired && notifiedDirection !== result.wantsRtl) {
    notifiedDirection = result.wantsRtl;
    Alert.alert(RELOAD_NOTICE.title, RELOAD_NOTICE.message);
  }
  return result;
}
