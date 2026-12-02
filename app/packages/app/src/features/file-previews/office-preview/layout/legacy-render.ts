import { OfficeReadError } from "../model";
import {
  LegacyBudget,
  legacyActive,
  legacyEscape,
  openLegacyContainer,
  type LegacyActivity,
} from "./legacy-container";
import { renderLegacyDoc } from "./legacy-doc";
import { renderLegacyPpt } from "./legacy-ppt";
export interface LegacyOfficeLayout {
  body: string;
  width: number;
  pages: number;
  partial: number;
}
/** Root integrates this pure leaf; original Reading/parsers/host authority stay untouched. */
export async function renderLegacyOfficeLayout(
  bytes: Uint8Array,
  format: "DOC" | "PPT",
  slide: number,
  activity: LegacyActivity = {},
): Promise<LegacyOfficeLayout> {
  if (!Number.isSafeInteger(slide) || slide < 0) throw new OfficeReadError("OFFICE_INVALID");
  if (format !== "DOC" && format !== "PPT") throw new OfficeReadError("OFFICE_UNSUPPORTED");
  const budget = new LegacyBudget(activity),
    container = await openLegacyContainer(bytes, activity);
  legacyActive(activity);
  const geometry =
    format === "DOC"
      ? renderLegacyDoc(container, budget)
      : renderLegacyPpt(container, slide, budget);
  if (budget.limitations.size)
    budget.append(
      `<aside class="legacy-layout-limitations" data-legacy-fallback="supported-subset">Layout approximations: ${[...budget.limitations].map(legacyEscape).join(", ")}</aside>`,
    );
  legacyActive(activity);
  return { body: budget.finish(), ...geometry, partial: budget.partial };
}
