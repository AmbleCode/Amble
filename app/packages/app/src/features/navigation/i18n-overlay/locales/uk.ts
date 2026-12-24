// Ukrainian is an Amble-only catalog (there is no base uk catalog), so the only overlay is the
// plural forms its counted strings were missing.
import { uk as ukCatalog } from "@/i18n/resources/uk";
import { pluralFormResources } from "@/i18n/resources/plural-forms";
import { localizeResources } from "../localize";
import { mergeResources } from "../merge";

export const uk = mergeResources(ukCatalog, pluralFormResources.uk);
export const ukLocalized = localizeResources(uk, "uk");
