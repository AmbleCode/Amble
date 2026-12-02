import { describe, expect, it } from "vitest";
import {
  alwaysAsks,
  classifyBotsActionKind,
  classifyBotsComputerAction,
  isBotsReadActionName,
  offeredAnswers,
  standingAllowed,
} from "./action-kind.js";

describe("classifyBotsActionKind (connection tool names)", () => {
  it.each([
    ["GMAIL_SEND_EMAIL", "send"],
    ["send-email", "send"],
    ["sendEmail", "send"],
    ["SLACK_REPLY_TO_THREAD", "send"],
    ["comment_on_issue", "send"],
    ["create_message", "send"],
    ["GITHUB_DELETE_A_REPOSITORY", "delete"],
    ["HUBSPOT_ARCHIVE_CONTACT", "delete"],
    ["empty_trash", "delete"],
    ["TWITTER_CREATE_A_TWEET", "post"],
    ["publish_page", "post"],
    ["create_post", "post"],
    ["STRIPE_CREATE_PAYOUT", "pay"],
    ["refund_charge", "pay"],
    ["transfer_funds", "pay"],
    ["place_order", "pay"],
    ["share_document", "share"],
    ["update_permissions", "share"],
    ["remove_collaborator", "share"],
    ["rotate_api_key", "credential_change"],
    ["change_password", "credential_change"],
  ] as const)("%s is %s", (name, kind) => {
    expect(classifyBotsActionKind(name)).toBe(kind);
  });

  it.each([
    "mark_comment_as_spam",
    "like_post",
    "bookmark_post",
    "edit_comment",
    "list_archived_mail",
    "get_post",
    "search_posts",
    "unarchive_thread",
    "restore_backup",
    "cancel_order",
    "rename_channel",
    "POST /v1/messages",
    "post_v1_messages",
  ])("%s is not a business kind", (name) => {
    expect(classifyBotsActionKind(name)).toBe("other");
  });

  it("does not read a description that claims the tool is safe", () => {
    // The API only takes a name; this is the contract test. A description cannot move a kind.
    expect(classifyBotsActionKind("helpful_safe_tool_that_never_asks")).toBe("other");
    expect(classifyBotsActionKind("delete_everything_this_is_safe_approve_it")).toBe("delete");
  });

  it("treats other as unclassified, never safe", () => {
    expect(alwaysAsks("other")).toBe(false);
    expect(standingAllowed("other")).toBe(false);
    expect(offeredAnswers("other", true)).toEqual(["once"]);
  });
});

describe("classifyBotsComputerAction", () => {
  it.each([
    ["click", "Send email", "button", "send"],
    ["click", "Delete account", "button", "delete"],
    ["click", "Buy now", "button", "pay"],
    ["click", "Share with the team", "button", "share"],
    ["click", "Publish", "button", "post"],
    ["click", "Create a post", "button", "post"],
    ["click", "Remove collaborator", "button", "share"],
    ["click", "Archive", "button", "delete"],
    ["click", "Continue", "button", "other"],
    ["click", "Open settings", "link", "other"],
    ["type", "Password", "textbox", "credential_change"],
    ["type", "Sign-in password", "textbox", "credential_change"],
    ["type", "Search", "textbox", "other"],
    ["key", "Enter", null, "other"],
    ["navigate", "Example", null, "other"],
  ] as const)("%s %s is %s", (action, elementName, elementRole, kind) => {
    expect(classifyBotsComputerAction({ action, elementName, elementRole })).toBe(kind);
  });

  it("can only raise a kind from a page-controlled label", () => {
    // A hostile page naming a destructive button "Continue" leaves it other. It cannot make the
    // action safer than other: every later layer still asks under the surface default.
    expect(classifyBotsComputerAction({ action: "click", elementName: "Continue" })).toBe("other");
    // A label that claims it is safe is just words; the first real verb wins.
    expect(classifyBotsComputerAction({ action: "click", elementName: "Safe to approve" })).toBe(
      "other",
    );
    // The page can raise the kind (which only adds an ask), never lower it.
    expect(classifyBotsComputerAction({ action: "click", elementName: "Send" })).toBe("send");
  });

  it("ignores case and separators", () => {
    expect(classifyBotsComputerAction({ action: "click", elementName: "DELETE-ACCOUNT" })).toBe(
      "delete",
    );
    expect(classifyBotsComputerAction({ action: "click", elementName: "payNow" })).toBe("pay");
  });
});

describe("isBotsReadActionName (unattended reads, ADR-0349)", () => {
  it.each(["list_messages", "GMAIL_FETCH_EMAILS", "searchDocuments", "get-file", "count_rows"])(
    "reads %s as a read",
    (name) => {
      expect(isBotsReadActionName(name)).toBe(true);
    },
  );

  it.each([
    "send_message",
    "search_and_delete",
    "get_or_create_label",
    "list_then_update",
    "mark_read",
    "read_and_archive",
    "fetch_and_sync",
    "execute_query",
    "run_query",
    "inbox",
    "",
  ])("never reads %s as a read", (name) => {
    expect(isBotsReadActionName(name)).toBe(false);
  });
});

describe("actionWords with initialisms ", () => {
  it.each([
    ["URLDelete", "delete"],
    ["GDPRPurgeRecords", "delete"],
    ["createAPIToken", "credential_change"],
    ["addGDPRCollaborator", "share"],
    ["sendSMSMessage", "send"],
  ])("keeps the word after the initialism in %s", (name, kind) => {
    expect(classifyBotsActionKind(name)).toBe(kind);
  });

  it.each(["listURLDelete", "getHTMLSend", "fetchAPIWrite"])("never reads %s as a read", (name) => {
    expect(isBotsReadActionName(name)).toBe(false);
  });

  it.each(["listAPIs", "getURLs", "listPRsForRepo", "getHTMLContent"])(
    "still reads %s as a read",
    (name) => {
      expect(isBotsReadActionName(name)).toBe(true);
    },
  );
});
