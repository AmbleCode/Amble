import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useOptionalToast } from "@/contexts/toast-api-context";

const announced = new Set<string>();

/**
 * Says once per app session that a saved model has retired and its replacement is in use. Does
 * nothing when the saved model is current or has no replacement.
 */
export function useRetiredModelRemapNotice(
  remap: { from: string; to: string } | null | undefined,
): void {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  const from = remap?.from;
  const to = remap?.to;
  useEffect(() => {
    if (!from || !to || !toast) return;
    const key = `${from}>${to}`;
    if (announced.has(key)) return;
    announced.add(key);
    toast.show(t("modelCatalogue.remapped", { from, to }), { variant: "default" });
  }, [from, t, to, toast]);
}
