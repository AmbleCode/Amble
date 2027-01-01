/**
 * @vitest-environment jsdom
 */
import {
  buildPressProbeExpression,
  readPressProbeAnswer,
  type BrowserAutomationPressInput,
} from "@getpaseo/protocol/browser-automation/press-guard";
import { afterEach, describe, expect, it } from "vitest";

function look(selector: string | null, input: BrowserAutomationPressInput) {
  const element = selector ? `document.querySelector(${JSON.stringify(selector)})` : "null";
  // The hosts run exactly this expression in the page.
  const raw: unknown = window.eval(buildPressProbeExpression(element, input));
  return readPressProbeAnswer(raw);
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the page probe", () => {
  it("names the button pressed and says its form sends written words", () => {
    document.body.innerHTML = `<form><textarea>hello there</textarea><button id="go"><span id="in">Continue</span></button></form>`;
    expect(look("#in", { kind: "click" })).toMatchObject({
      outcome: "press",
      press: { label: "Continue", control: "button", submits: true, writes: true },
    });
  });

  it("sees a payment form", () => {
    document.body.innerHTML = `<input autocomplete="cc-number"><button id="go">Continue</button>`;
    expect(look("#go", { kind: "click" }).press?.pays).toBe(true);
  });

  it("reads Enter where the keys are, and ignores Shift+Enter and arrows", () => {
    document.body.innerHTML = `<form><textarea id="box">see you soon</textarea></form>`;
    document.querySelector<HTMLTextAreaElement>("#box")!.focus();
    expect(look(null, { kind: "key", key: "Control+Enter" }).press).toMatchObject({
      mode: "key",
      control: "field",
      writes: true,
      submits: true,
    });
    expect(look(null, { kind: "key", key: "Shift+Enter" }).outcome).toBe("nothing");
    expect(look(null, { kind: "key", key: "ArrowDown" }).outcome).toBe("nothing");
    expect(look(null, { kind: "key", key: "Backspace" }).outcome).toBe("nothing");
  });

  it("marks a delete or shortcut key pressed outside a field", () => {
    document.body.innerHTML = `<div id="row" tabindex="0">Invoice</div>`;
    expect(look("#row", { kind: "key", key: "Delete" }).press?.shortcut).toBe("delete");
    expect(look("#row", { kind: "key", key: "#" }).press?.shortcut).toBe("key");
  });

  it("names the option a choice would pick", () => {
    document.body.innerHTML = `<select id="s"><option value="1">Keep</option><option value="2">Delete account</option></select>`;
    expect(look("#s", { kind: "select", value: "2" }).press?.label).toBe("Delete account");
  });

  it("answers unknown for a frame and for anything malformed", () => {
    document.body.innerHTML = `<iframe id="f"></iframe>`;
    expect(look("#f", { kind: "click" }).outcome).toBe("unknown");
    expect(readPressProbeAnswer({ outcome: "press" }).outcome).toBe("unknown");
    expect(readPressProbeAnswer(undefined).outcome).toBe("unknown");
  });
});

describe("secret fields", () => {
  const typed = (html: string) => {
    document.body.innerHTML = html;
    return look("input", { kind: "type", ref: "@e1" }).press?.secret;
  };

  it("knows a password or code field from an ordinary one", () => {
    expect(typed('<input type="password">')).toBe("password");
    expect(typed('<input type="text" autocomplete="current-password">')).toBe("password");
    expect(typed('<input autocomplete="one-time-code">')).toBe("code");
    expect(typed('<input name="verification_code">')).toBe("code");
    expect(typed('<input name="otp">')).toBe("code");
    expect(typed('<input name="email">')).toBeUndefined();
    expect(typed('<input name="footprint">')).toBeUndefined();
    expect(typed('<input autocomplete="cc-number">')).toBe("card");
    expect(typed('<input name="cvc">')).toBe("card");
  });

  it("says which secret fields a page holds for a script to reach", () => {
    document.body.innerHTML = '<input name="q">';
    expect(look(null, { kind: "page" }).press?.secrets).toEqual([]);
    document.body.innerHTML =
      '<input type="password"><input name="otp"><input autocomplete="cc-number"><div></div>';
    const shadow = document.querySelector("div")!.attachShadow({ mode: "open" });
    shadow.innerHTML = '<input type="password">';
    expect(look(null, { kind: "page" }).press?.secrets?.sort()).toEqual([
      "card",
      "code",
      "password",
    ]);
  });
});
