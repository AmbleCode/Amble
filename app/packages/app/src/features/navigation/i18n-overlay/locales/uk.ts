// Ukrainian is an Amble-only catalog (there is no base uk catalog), so there is no overlay to merge.
import { uk } from "@/i18n/resources/uk";
import { localizeResources } from "../localize";

export { uk };
export const ukLocalized = localizeResources(uk, "uk");
