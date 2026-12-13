import type { managerEnglish } from "../manager";
import { managerDe } from "./de";
import { managerId } from "./id";
import { managerIt } from "./it";
import { managerPl } from "./pl";
import { managerTr } from "./tr";
import { managerZhTW } from "./zh-TW";
import { managerAr } from "./ar";
import { managerEs } from "./es";
import { managerFr } from "./fr";
import { managerJa } from "./ja";
import { managerKo } from "./ko";
import { managerPtBR } from "./pt-BR";
import { managerRu } from "./ru";
import { managerZhCN } from "./zh-CN";

type StringLeaves<T> = {
  [Key in keyof T]: T[Key] extends string ? string : StringLeaves<T[Key]>;
};
export type ManagerLocale = StringLeaves<typeof managerEnglish>;
export {
  managerZhTW,
  managerTr,
  managerPl,
  managerIt,
  managerId,
  managerDe,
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
  de: managerDe,
  id: managerId,
  it: managerIt,
  pl: managerPl,
  tr: managerTr,
  "zh-TW": managerZhTW,
};
