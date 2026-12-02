/**
 * Amble no longer offers hosted models. A saved selection that names one resolves to the
 * person's default provider; these strings say so. Locale files other than en/uk carry the
 * same keys inline (`retiredHostedModel`).
 */
export const retiredHostedModelResources = {
  en: {
    label: "Model unavailable",
    reason:
      "Amble no longer offers this model or provider (hosted models and OmniRoute). Choose another provider or model to continue.",
    notice:
      "Your saved model is no longer offered (hosted Amble models and OmniRoute are gone). Using your default provider instead.",
  },
  uk: {
    label: "Модель недоступна",
    reason:
      "Amble більше не пропонує розміщені моделі. Виберіть іншого постачальника або іншу модель.",
    notice:
      "Вашу збережену розміщену модель Amble більше не пропонують. Натомість використовується ваш постачальник за замовчуванням.",
  },
};
