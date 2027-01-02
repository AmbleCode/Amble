import { expect, it } from "vitest";
import { i18n } from "@/i18n/i18next";
import { setByHint } from "./set-by-hint";

it("does not show people a variable that carries the old product name", () => {
  expect(setByHint(i18n.t, "PASEO_VOICE_MODE_ENABLED")).toBe(
    "Set by an environment variable on this computer",
  );
  expect(setByHint(i18n.t, "OPENAI_API_KEY")).toBe("Set by OPENAI_API_KEY");
});
