export class LocalModelError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "LocalModelError";
  }
}

export const LOCAL_MODEL_DOC = "docs/local-models.html";

export const LOCAL_MODEL_CODES = {
  installUnknownRecipe: "LOCAL_MODEL_INSTALL_UNKNOWN_RECIPE",
  recommendationFailed: "LOCAL_MODEL_RECOMMENDATION_FAILED",
} as const;
