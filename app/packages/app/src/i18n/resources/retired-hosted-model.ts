/**
 * Amble no longer offers hosted models. A saved selection that names one resolves to the
 * person's default provider; these strings name that state and explain it. Locale files other
 * than en/uk carry the same keys inline (`retiredHostedModel`).
 */
export const retiredHostedModelResources = {
  en: {
    label: "Model unavailable",
    reason:
      "Amble no longer offers this model or provider (hosted models and OmniRoute). Choose another provider or model to continue.",
  },
  uk: {
    label: "Модель недоступна",
    reason:
      "Amble більше не пропонує розміщені моделі. Виберіть іншого постачальника або іншу модель.",
  },
};
