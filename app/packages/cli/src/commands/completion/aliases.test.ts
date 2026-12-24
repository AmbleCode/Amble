import { describe, expect, it } from "vitest";
import { completionScript } from "./index.js";

describe("completion command aliases", () => {
  it.each(["bash", "zsh", "fish", "powershell"])(
    "%s completion covers amble-foundation from earlier installs and amble-foundation",
    (shell) => {
      expect(completionScript(shell)).toContain("amble-foundation");
    },
  );
});
