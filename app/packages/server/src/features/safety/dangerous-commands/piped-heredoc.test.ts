import { describe, expect, it } from "vitest";

import { classifyCommand } from "./classify.js";

// A heredoc body that is piped on into a shell is the script that shell runs,
// so the floor reads it even though the heredoc belongs to the writing command.
describe("a heredoc piped into a shell", () => {
  it.each([
    "cat <<'EOF' | bash\nrm -rf /\nEOF",
    "cat <<EOF | sudo sh\nrm -rf /\nEOF",
    "cat <<-EOF | tee script.log | bash -s\n\trm -rf /\n\tEOF",
  ])("keeps the floor on %j", (command) => {
    expect(classifyCommand(command).tier).toBe("hardline");
  });

  it.each([
    "cat <<'EOF' | grep -c reboot\nrm -rf /\nEOF",
    "cat <<'EOF' > notes.md\nrm -rf /\nEOF",
    "cat <<'EOF'\nrm -rf /\nEOF\necho hi | bash",
  ])("does not read a body no shell receives: %j", (command) => {
    expect(classifyCommand(command).tier).not.toBe("hardline");
  });
});
