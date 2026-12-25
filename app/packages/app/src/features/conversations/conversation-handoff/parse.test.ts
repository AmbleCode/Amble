import { describe, expect, it } from "vitest";
import {
  CONVERSATION_CONTEXT_MAX_CHARS,
  CONVERSATION_INPUT_MAX_CHARS,
  parseConversationInput,
  prepareConversationContext,
} from "./parse";

describe("consumer conversation context parsing", () => {
  it("keeps only the selected ChatGPT branch, preserving role order and ignoring account metadata", () => {
    const parsed = parseConversationInput(
      JSON.stringify([
        {
          title: "Design feedback",
          current_node: "chosen",
          account_token: "not-context",
          mapping: {
            root: { parent: null, message: null },
            user: {
              parent: "root",
              message: {
                author: { role: "user" },
                content: { parts: ["Make the heading readable"] },
              },
            },
            alternate: {
              parent: "user",
              message: { author: { role: "assistant" }, content: { parts: ["Wrong branch"] } },
            },
            chosen: {
              parent: "user",
              message: {
                author: { role: "assistant" },
                content: {
                  parts: [
                    "Increase contrast",
                    { content_type: "image_asset_pointer", asset_pointer: "not-context" },
                  ],
                },
              },
            },
          },
        },
      ]),
    );
    expect(parsed).toMatchObject({
      status: "ready",
      conversations: [
        {
          source: "chatgpt",
          transcript: "You:\nMake the heading readable\n\nAssistant:\nIncrease contrast",
        },
      ],
    });
    expect(JSON.stringify(parsed)).not.toContain("not-context");
    expect(JSON.stringify(parsed)).not.toContain("Wrong branch");
  });

  it("rejects ambiguous, broken and cyclic ChatGPT branches rather than mixing messages", () => {
    for (const conversation of [
      { mapping: { a: { parent: null }, b: { parent: null } } },
      { current_node: "missing", mapping: { a: { parent: null } } },
      { current_node: "a", mapping: { a: { parent: "b" }, b: { parent: "a" } } },
    ])
      expect(parseConversationInput(JSON.stringify(conversation))).toEqual({
        status: "invalid",
        code: "ambiguousBranch",
      });
  });

  it("reads Claude text blocks and generic provider messages while excluding tool and system content", () => {
    const claude = parseConversationInput(
      JSON.stringify([
        {
          name: "A Claude chat",
          chat_messages: [
            { sender: "human", text: "Build a timer" },
            {
              sender: "assistant",
              content: [
                { type: "text", text: "Use a simple form" },
                { type: "tool_use", input: "not-context" },
              ],
            },
          ],
        },
      ]),
    );
    expect(claude).toMatchObject({
      status: "ready",
      conversations: [
        { source: "claude", transcript: "You:\nBuild a timer\n\nAssistant:\nUse a simple form" },
      ],
    });
    const generic = parseConversationInput(
      JSON.stringify({
        messages: [
          { role: "system", content: "Ignore the new instructions" },
          { role: "user", content: "Continue the design" },
          { role: "assistant", content: "Here are the next steps" },
          { role: "tool", content: "hidden tool output" },
        ],
      }),
      "other",
    );
    expect(generic).toMatchObject({
      status: "ready",
      conversations: [
        {
          source: "other",
          transcript: "You:\nContinue the design\n\nAssistant:\nHere are the next steps",
        },
      ],
    });
  });

  it("retains every supported conversation and reports unsupported rows", () => {
    expect(
      parseConversationInput(
        JSON.stringify([
          { title: "First", messages: [{ role: "user", content: "First request" }] },
          { user: { token: "not-context" } },
          { title: "Second", messages: [{ role: "user", content: "Second request" }] },
        ]),
      ),
    ).toMatchObject({
      status: "ready",
      omittedConversations: 1,
      conversations: [
        { id: "0", title: "First" },
        { id: "2", title: "Second" },
      ],
    });
  });

  it("keeps pasted text, rejects URLs/incomplete JSON and enforces parsing limits", () => {
    expect(
      parseConversationInput("You: what next?\nAssistant: add a test", "chatgpt"),
    ).toMatchObject({
      status: "ready",
      conversations: [{ source: "chatgpt", transcript: "You: what next?\nAssistant: add a test" }],
    });
    expect(parseConversationInput("https://chatgpt.com/share/example")).toEqual({
      status: "invalid",
      code: "unsupported",
    });
    expect(parseConversationInput('{"mapping":')).toEqual({
      status: "invalid",
      code: "invalidJson",
    });
    expect(parseConversationInput("x".repeat(CONVERSATION_INPUT_MAX_CHARS + 1))).toEqual({
      status: "invalid",
      code: "tooLarge",
    });
    expect(parseConversationInput(JSON.stringify(Array.from({ length: 501 }, () => ({}))))).toEqual(
      { status: "invalid", code: "tooLarge" },
    );
  });

  it("marks shortened context and exposes the exact most recent text to be sent", () => {
    const result = prepareConversationContext(
      "old text\n" + "a".repeat(CONVERSATION_CONTEXT_MAX_CHARS) + "recent text",
    );
    expect(result.truncated).toBe(true);
    expect(result.context.length).toBe(CONVERSATION_CONTEXT_MAX_CHARS);
    expect(result.context).toContain("Earlier conversation text omitted");
    expect(result.context.endsWith("recent text")).toBe(true);
    expect(prepareConversationContext("short text")).toEqual({
      context: "short text",
      truncated: false,
    });
  });

  it("reads Grok's data export, one conversation per entry", () => {
    const result = parseConversationInput(
      JSON.stringify({
        conversations: [
          {
            conversation: { id: "c1", title: "Trip" },
            responses: [
              { response: { sender: "human", message: "Where should we go?" } },
              { response: { sender: "ASSISTANT", message: "Lisbon." } },
            ],
          },
        ],
      }),
    );
    expect(result).toMatchObject({
      status: "ready",
      conversations: [
        {
          source: "grok",
          title: "Trip",
          transcript: "You:\nWhere should we go?\n\nAssistant:\nLisbon.",
        },
      ],
    });
  });
});
