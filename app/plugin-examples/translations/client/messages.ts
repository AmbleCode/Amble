// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { defineTranslations } from "@amble/plugin/client";
import en from "./locales/en.json";
import zhCN from "./locales/zh-CN.json";

export const messages = defineTranslations({ resources: { en, "zh-CN": zhCN } });
