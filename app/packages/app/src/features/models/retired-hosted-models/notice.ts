import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useOptionalToast } from "@/contexts/toast-api-context";

let announced = false;

/** Announce once per app session that a saved hosted model was replaced by the default provider. */
export function useRetiredHostedModelNotice(active: boolean): void {
  const { t } = useTranslation();
  const toast = useOptionalToast();
  useEffect(() => {
    if (!active || announced || !toast) return;
    announced = true;
    toast.show(t("retiredHostedModel.notice"), { variant: "default" });
  }, [active, t, toast]);
}

export function resetRetiredHostedModelNoticeForTests(): void {
  announced = false;
}
