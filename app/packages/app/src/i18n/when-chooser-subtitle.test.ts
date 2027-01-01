import { expect, it } from "vitest";
import { whenChooserResources } from "./resources/when-chooser";

// The sheet header draws one line and cuts the rest off.
it("keeps the trigger chooser subtitle short enough for a phone", () => {
  for (const { subtitle } of Object.values(whenChooserResources)) {
    expect(subtitle.length).toBeLessThanOrEqual(45);
  }
});
