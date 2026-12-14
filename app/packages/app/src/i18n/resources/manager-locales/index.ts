import type { managerEnglish } from "../manager";
import { managerAr } from "./ar";
import { managerEs } from "./es";
import { managerFr } from "./fr";
import { managerJa } from "./ja";
import { managerKo } from "./ko";
import { managerPtBR } from "./pt-BR";
import { managerRu } from "./ru";
import { managerZhCN } from "./zh-CN";

type StringLeaves<T> = { [Key in keyof T]: T[Key] extends string ? string : StringLeaves<T[Key]> };
export type ManagerLocale = StringLeaves<typeof managerEnglish>;
export {
  managerAr,
  managerEs,
  managerFr,
  managerJa,
  managerKo,
  managerPtBR,
  managerRu,
  managerZhCN,
};
export const managerLocales = {
  ar: managerAr,
  es: managerEs,
  fr: managerFr,
  ja: managerJa,
  ko: managerKo,
  "pt-BR": managerPtBR,
  ru: managerRu,
  "zh-CN": managerZhCN,
};
