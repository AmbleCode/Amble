import { afterEach, describe, expect, test, vi } from "vitest";
import { SECURITY_RULES } from "../server/patterns";
import { fileChangeFrom, scan } from "../server/scan";
import { BATCH_MS, createWatcher, type WatchedAgent } from "../server/watcher";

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

  function setup(send: WatchedAgent["send"] = async () => undefined) {
    vi.useFakeTimers();
    let emit: (event: { event: { type: string } }) => void = () => undefined;
    const release = vi.fn();
    const spy = vi.fn(send);
    const agent: WatchedAgent = {
      timeline: {
        subscribe(handler) {
          emit = handler;
          return release;
        },
      },
      send: spy,
    };
    const watcher = createWatcher(() => undefined);
    watcher.turnStarted("a1", () => agent);
    const write = (filePath: string, content: string) =>
      emit({
        event: {
          type: "timeline",
          item: {
            type: "tool_call",
            status: "completed",
            detail: { type: "write", filePath, content },
          },
        },
      } as never);
    return { watcher, write, send: spy, release };
  }

  test("one safe mid-turn message for edits that land together", async () => {
    const { write, send } = setup();
    write("a.js", "eval(x)");
    write("b.js", "el.innerHTML = x");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toContain("eval_injection in a.js");
    expect(send.mock.calls[0]![0]).toContain("innerHTML_xss in b.js");
    expect(send.mock.calls[0]![1]).toEqual({ safeFollowup: true });
  });

  test("a rule warns once per file", async () => {
    const { write, send } = setup();
    write("a.js", "eval(x)");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    write("a.js", "eval(y) // safe: constant");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("clean code sends nothing", async () => {
    const { write, send } = setup();
    write("a.js", "export const a = 1");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(send).not.toHaveBeenCalled();
  });

  test("a refused steer is queued when the reply completes", async () => {
    let calls = 0;
    const { watcher, write, send } = setup(async () => {
      if (++calls === 1) throw new Error("steer unavailable");
    });
    write("a.js", "eval(x)");
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    await watcher.turnEnded("a1", "completed");
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![1]).toEqual({ activeTurnBehavior: "queue" });
  });

  test.each(["canceled", "failed"] as const)("a %s reply is not restarted", async (outcome) => {
    const { watcher, write, send } = setup();
    write("a.js", "eval(x)");
    await watcher.turnEnded("a1", outcome);
    await vi.advanceTimersByTimeAsync(BATCH_MS);
    expect(send).not.toHaveBeenCalled();
  });

  test("closing releases the subscription", () => {
    const { watcher, release } = setup();
    watcher.close();
    expect(release).toHaveBeenCalledTimes(1);
  });
});
