import { describe, expect, it } from "vitest";
import { completionScript } from "./index.js";

describe("completion command aliases", () => {
  it.each(["bash", "zsh", "fish", "powershell"])(
    "%s completion covers lyre-foundation from earlier installs and amble-foundation",
    (shell) => {
      expect(completionScript(shell)).toContain("lyre-foundation");
      expect(completionScript(shell)).toContain("amble-foundation");
    },
  );
});
