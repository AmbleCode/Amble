import { afterEach, describe, expect, test, vi } from "vitest";
import { SECURITY_RULES } from "./patterns.js";
import { fileChangeFrom, scan } from "./scan.js";
import { BATCH_MS, createWatcher, type WatchedAgents } from "./watcher.js";

const names = (path: string, content: string) => scan({ path, content }).map((rule) => rule.name);

describe("rules", () => {
  test.each([
    ["github_actions_workflow", "/r/.github/workflows/ci.yml", ""],
    ["child_process_exec", "a.ts", "execSync(cmd)"],
    ["new_function_injection", "a.js", "new Function(body)"],
    ["eval_injection", "a.js", "eval(input)"],
    ["react_dangerously_set_html", "a.tsx", "dangerouslySetInnerHTML={x}"],
    ["document_write_xss", "a.js", "document.write(x)"],
    ["innerHTML_xss", "a.js", "el.innerHTML = x"],
    ["pickle_deserialization", "a.py", "pickle.loads(data)"],
    ["os_system_injection", "a.py", "os.system(cmd)"],
    ["python_subprocess_shell", "a.py", "subprocess.run(cmd, shell=True)"],
    ["go_exec_shell_injection", "a.go", 'exec.Command("sh", "-c", x)'],
    ["unsafe_yaml_load", "a.py", "yaml.load(f)"],
    ["node_createcipher_no_iv", "a.js", "crypto.createCipher('aes', k)"],
    ["aes_ecb_mode", "a.js", "'aes-256-ecb'"],
    ["tls_verification_disabled", "a.js", "rejectUnauthorized: false"],
    ["marshal_loads", "a.py", "marshal.loads(b)"],
    ["shelve_open", "a.py", "shelve.open(p)"],
    ["xml_unsafe_parse", "a.py", "ET.fromstring(s)"],
    ["pickle_variants_load", "a.py", "dill.load(f)"],
    ["outerHTML_xss", "a.js", "el.outerHTML = x"],
    ["insertAdjacentHTML_xss", "a.js", "el.insertAdjacentHTML('beforeend', x)"],
    ["script_src_without_sri", "a.html", '<script src="https://cdn.test/x.js">'],
    ["torch_unsafe_load", "a.py", "torch.load(path)"],
    ["yaml_unsafe_load_variants", "a.py", "yaml.unsafe_load(f)"],
    ["pickle_wrapper_load", "a.py", "joblib.load(path)"],
  ])("%s", (rule, path, content) => {
    expect(names(path, content)).toContain(rule);
  });

  test("all 25 upstream rules are present", () => {
    expect(new Set(SECURITY_RULES.map((rule) => rule.name)).size).toBe(25);
  });

  test.each([
    ["a.py", "model.eval()"],
    ["notes.md", "never call eval(x)"],
    ["a.py", "exec(code)"],
    ["a.ts", "regex.exec(line)"],
    ["a.py", "yaml.load(f, Loader=yaml.SafeLoader)"],
    ["a.py", "torch.load(p, weights_only=True)"],
    ["a.html", '<script src="https://cdn.test/x.js" integrity="sha384-abc">'],
  ])("leaves %s: %s alone", (path, content) => {
    expect(names(path, content)).toEqual([]);
  });
});

describe("timeline items", () => {
  const call = (detail: object, status = "completed") => ({ type: "tool_call", status, detail });

  test("reads writes, edits and the added lines of a diff", () => {
    expect(fileChangeFrom(call({ type: "write", filePath: "C:\\r\\a.js", content: "x" }))).toEqual({
      path: "C:/r/a.js",
      content: "x",
    });
    expect(fileChangeFrom(call({ type: "edit", filePath: "a.js", newString: "y" }))?.content).toBe(
      "y",
    );
    const unifiedDiff = "--- a/a.js\n+++ b/a.js\n@@\n-eval(old)\n+safe()\n context";
    expect(fileChangeFrom(call({ type: "edit", filePath: "a.js", unifiedDiff }))?.content).toBe(
      "safe()",
    );
  });

  test("ignores unfinished calls and other tools", () => {
    expect(fileChangeFrom(call({ type: "write", filePath: "a.js" }, "running"))).toBeNull();
    expect(fileChangeFrom(call({ type: "read", filePath: "a.js", content: "eval(x)" }))).toBeNull();
    expect(fileChangeFrom({ type: "assistant_message", text: "eval(x)" })).toBeNull();
  });
});

describe("delivery", () => {
  afterEach(() => vi.useRealTimers());

  function setup(steerResult: () => Promise<boolean> = async () => true) {
    vi.useFakeTimers();
    const steer = vi.fn<WatchedAgents["steer"]>(steerResult);
    const afterReply = vi.fn<WatchedAgents["afterReply"]>(async () => {});
    const watcher = createWatcher({ steer, afterReply }, () => undefined);
    watcher.turnStarted("a1");
    const write = (filePath: string, content: string) =>
      watcher.item("a1", {
        type: "tool_call",
        status: "completed",
        detail: { type: "write", filePath, content },
      });
    return { watcher, write, steer, afterReply };
  }

  test("one message into the running reply for edits that land together", async () => {
    const { write, steer } = setup();
    write("a.js", "eval(x)");
    write("b.js", "el.innerHTML = x");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(steer).toHaveBeenCalledTimes(1);
    expect(steer.mock.calls[0]![1]).toContain("eval_injection in a.js");
    expect(steer.mock.calls[0]![1]).toContain("innerHTML_xss in b.js");
  });

  test("a rule warns once per file", async () => {
    const { write, steer } = setup();
    write("a.js", "eval(x)");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    write("a.js", "eval(y) // safe: constant");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(steer).toHaveBeenCalledTimes(1);
  });

  test("clean code sends nothing", async () => {
    const { write, steer } = setup();
    write("a.js", "export const a = 1");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(steer).not.toHaveBeenCalled();
  });

  test.each([
    ["refused", async () => false],
    ["failing", () => Promise.reject(new Error("steer unavailable"))],
  ])("a %s steer is sent when the reply completes", async (_name, result) => {
    const { watcher, write, afterReply } = setup(result);
    write("a.js", "eval(x)");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    await watcher.turnEnded("a1", "completed");
    expect(afterReply).toHaveBeenCalledTimes(1);
  });

  test.each(["canceled", "failed"] as const)("a %s reply is not restarted", async (outcome) => {
    const { watcher, write, steer, afterReply } = setup();
    write("a.js", "eval(x)");
    await watcher.turnEnded("a1", outcome);
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(steer).not.toHaveBeenCalled();
    expect(afterReply).not.toHaveBeenCalled();
  });

  test("history outside a reply is not scanned", async () => {
    const { watcher, write, steer } = setup();
    await watcher.turnEnded("a1", "completed");
    write("a.js", "eval(x)");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(steer).not.toHaveBeenCalled();
  });
});
