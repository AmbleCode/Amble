import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_KEPT_SIDE_ANSWERS,
  dismissSideAnswer,
  keepSideAnswer,
  readKeptSideAnswer,
} from "./index";

const answer = (agentId: string, text = "yes") => ({ agentId, question: "ok?", answer: text });

describe("kept side answers", () => {
  beforeEach(() => {
    for (let index = 0; index <= MAX_KEPT_SIDE_ANSWERS; index += 1)
      dismissSideAnswer("host", `chat-${index}`);
    dismissSideAnswer("host", "left");
    dismissSideAnswer("host", "open");
    dismissSideAnswer("other-host", "left");
  });

  it("keeps a late answer for the chat that asked, and shows it nowhere else", () => {
    // The person asked in "left", then moved on before the reply landed.
    keepSideAnswer("host", answer("left"));

    expect(readKeptSideAnswer("host", "open")).toBeNull();
    expect(readKeptSideAnswer("other-host", "left")).toBeNull();
    expect(readKeptSideAnswer("host", "left")).toEqual(answer("left"));
  });

  it("holds one answer per chat until it is dismissed", () => {
    keepSideAnswer("host", answer("left", "first"));
    keepSideAnswer("host", answer("left", "second"));
    expect(readKeptSideAnswer("host", "left")?.answer).toBe("second");

    dismissSideAnswer("host", "left");
    expect(readKeptSideAnswer("host", "left")).toBeNull();
  });

  it("drops the oldest answer past the bound", () => {
    for (let index = 0; index <= MAX_KEPT_SIDE_ANSWERS; index += 1)
      keepSideAnswer("host", answer(`chat-${index}`));

    expect(readKeptSideAnswer("host", "chat-0")).toBeNull();
    expect(readKeptSideAnswer("host", "chat-1")).not.toBeNull();
    expect(readKeptSideAnswer("host", `chat-${MAX_KEPT_SIDE_ANSWERS}`)).not.toBeNull();
  });
});
