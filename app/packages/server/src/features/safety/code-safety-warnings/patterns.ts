/*
 * Adapted from plugins/security-guidance/hooks/patterns.py in anthropics/claude-plugins-official,
 * via NousResearch/hermes-agent. Copyright (c) Anthropic, PBC. and the security-guidance
 * contributors. Licensed under the Apache License, Version 2.0. Translated to TypeScript by Amble
 * Contributors; see THIRD_PARTY_NOTICES.md.
 */
export interface SecurityRule {
  name: string;
  reminder: string;
  regex?: RegExp;
  substrings?: readonly string[];
  /** Gates a content rule to relevant file types. */
  pathFilter?: (path: string) => boolean;
  /** Fires on the path alone; content is not read. */
  pathCheck?: (path: string) => boolean;
}

const JS_EXTS = [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".mts", ".cts", ".vue", ".svelte"];
const PY_EXTS = [".py", ".pyi", ".ipynb"];
const DOC_EXTS = [".md", ".mdx", ".txt", ".rst", ".json", ".yaml", ".yml"];
const endsWithAny = (path: string, exts: readonly string[]) => exts.some((e) => path.endsWith(e));
const jsOnly = (path: string) => endsWithAny(path, JS_EXTS);
const pyOnly = (path: string) => endsWithAny(path, PY_EXTS);
const notDocs = (path: string) => !endsWithAny(path, DOC_EXTS);

const DESERIALIZATION = `Loading pickle data (or equivalents: cPickle, cloudpickle, dill, marshal, shelve, joblib, pandas.read_pickle, numpy with allow_pickle=True) from untrusted sources allows arbitrary code execution.
For simple data, prefer JSON or msgspec. For typed objects, prefer a schema-validated deserializer. If this is safe or explicitly needed, say so in a comment.`;
const YAML_LOAD = `yaml.load() / yaml.unsafe_load() execute arbitrary Python via !!python/object tags.
Use yaml.safe_load(). If you need typed objects, parse with safe_load and validate the result against a schema.`;
const TORCH_LOAD = `torch.load() can unpickle arbitrary Python objects and run code.
If the file only contains tensors and simple data, pass weights_only=True.`;
const GITHUB_ACTIONS = `You are editing a GitHub Actions workflow. Never put untrusted input (issue or pull request titles and bodies, comments, commit messages, branch names such as github.head_ref, client_payload fields) directly in a run: command. Pass it through env: and quote the variable. Never use untrusted input in the ref: of actions/checkout.`;
const CHILD_PROCESS = `child_process.exec() runs the command string through a shell, so interpolated input can inject commands.
Prefer execFile() or spawn() with an argument array. Only use exec() if you need shell features and the input is safe.`;
const SUBPROCESS_SHELL = `subprocess with shell=True enables command injection.
Pass the arguments as a list without shell=True, e.g. subprocess.run(["ls", user_input]).`;
const GO_SHELL = `exec.Command with a shell (sh/bash) enables command injection.
Call the program directly, e.g. exec.Command("ping", "-c", "1", host), and validate the inputs.`;

export const SECURITY_RULES: readonly SecurityRule[] = [
  {
    name: "github_actions_workflow",
    reminder: GITHUB_ACTIONS,
    pathCheck: (path) =>
      path.includes(".github/workflows/") && endsWithAny(path, [".yml", ".yaml"]),
  },
  {
    name: "child_process_exec",
    reminder: CHILD_PROCESS,
    pathFilter: jsOnly,
    substrings: ["child_process.exec", "execSync("],
    regex: /(?<![a-zA-Z0-9_.])exec\(/,
  },
  {
    name: "new_function_injection",
    reminder:
      "new Function() with interpolated text is code injection. Use obj[key] for property access or a safe expression parser. Never put untrusted strings in the function body.",
    substrings: ["new Function"],
  },
  {
    name: "eval_injection",
    reminder:
      "eval() executes arbitrary code. Use JSON.parse() for data, ast.literal_eval() for Python literals, or a safe expression parser. If this is safe or explicitly needed, say so in a comment.",
    pathFilter: notDocs,
    regex: /(?<![a-zA-Z0-9_.])eval\(/,
  },
  {
    name: "react_dangerously_set_html",
    reminder:
      "dangerouslySetInnerHTML allows XSS with untrusted content. Sanitize it (for example with DOMPurify) or use a safe alternative.",
    substrings: ["dangerouslySetInnerHTML"],
  },
  {
    name: "document_write_xss",
    reminder: "document.write() allows XSS. Use createElement() and appendChild().",
    substrings: ["document.write"],
  },
  {
    name: "innerHTML_xss",
    reminder:
      "Setting innerHTML to untrusted content allows XSS. Use textContent, or sanitize the HTML.",
    substrings: [".innerHTML =", ".innerHTML="],
  },
  {
    name: "pickle_deserialization",
    reminder: DESERIALIZATION,
    pathFilter: pyOnly,
    regex: /(?<![a-zA-Z0-9_])pickle\.(loads?|Unpickler)\b|(?<![a-zA-Z0-9_])pkl_load\(/,
  },
  {
    name: "os_system_injection",
    reminder:
      "os.system() runs a shell and allows command injection. Use subprocess.run([...]) with a list of arguments.",
    pathFilter: pyOnly,
    regex: /\bos\.system\s*\(/,
    substrings: ["from os import system"],
  },
  {
    name: "python_subprocess_shell",
    reminder: SUBPROCESS_SHELL,
    regex: /subprocess\.(?:run|call|Popen|check_output|check_call)\(.*shell\s*=\s*True/,
  },
  {
    name: "go_exec_shell_injection",
    reminder: GO_SHELL,
    regex: /exec\.Command\(\s*"(?:sh|bash|\/bin\/sh|\/bin\/bash)"/,
  },
  {
    name: "unsafe_yaml_load",
    reminder: YAML_LOAD,
    regex: /\byaml\.load\s*\((?![^)\n]{0,80}\bSafe)/,
  },
  {
    name: "node_createcipher_no_iv",
    reminder:
      "Use crypto.createCipheriv() / createDecipheriv(). createCipher derives the key insecurely and was removed in Node 22.",
    regex: /\bcrypto\.(createCipher|createDecipher)\b/,
  },
  {
    name: "aes_ecb_mode",
    reminder: "Use AES-GCM, or AES-CBC with HMAC. ECB mode leaks plaintext structure.",
    regex: /\bAES\.MODE_ECB\b|\bmodes\.ECB\s*\(|["']aes-\d+-ecb["']/,
  },
  {
    name: "tls_verification_disabled",
    reminder:
      "Don't disable TLS verification; it allows man-in-the-middle attacks. For a self-signed dev certificate, trust its CA instead.",
    regex:
      /\bverify\s*=\s*False\b|rejectUnauthorized\s*:\s*false|InsecureSkipVerify\s*:\s*true|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0|ssl\._create_unverified_context|check_hostname\s*=\s*False/,
  },
  { name: "marshal_loads", reminder: DESERIALIZATION, regex: /\bmarshal\.loads?\s*\(/ },
  { name: "shelve_open", reminder: DESERIALIZATION, regex: /\bshelve\.open\s*\(/ },
  {
    name: "xml_unsafe_parse",
    reminder:
      "Use defusedxml. Python's standard XML parsers are vulnerable to external-entity and entity-expansion attacks.",
    regex:
      /\b(xml\.etree\.ElementTree|ElementTree|ET)\.(parse|fromstring|XML)\s*\(|\bminidom\.(parse|parseString)\s*\(|\bxml\.sax\.(parse|make_parser)\b/,
  },
  {
    name: "pickle_variants_load",
    reminder: DESERIALIZATION,
    regex: /\b(cPickle|cloudpickle|dill)\.(load|loads)\s*\(/,
  },
  {
    name: "outerHTML_xss",
    reminder: "Assigning outerHTML allows XSS like innerHTML does. Use textContent or sanitize.",
    substrings: [".outerHTML =", ".outerHTML="],
  },
  {
    name: "insertAdjacentHTML_xss",
    reminder: "insertAdjacentHTML allows XSS. Use insertAdjacentText() or sanitize the HTML.",
    substrings: [".insertAdjacentHTML("],
  },
  {
    name: "script_src_without_sri",
    reminder:
      'Add integrity="sha384-..." crossorigin="anonymous" to external script tags, so a compromised CDN cannot change the script.',
    regex:
      /<script\s+(?![^>]{0,400}integrity\s*=)[^>]{0,200}src\s*=\s*["'](?:https?:)?\/\/[^"']{1,300}["'][^>]{0,100}>/,
  },
  {
    name: "torch_unsafe_load",
    reminder: TORCH_LOAD,
    regex: /(?:\btorch\.load|\.torch_load)\s*\((?![^)\n]{0,200}weights_only\s*=\s*True)/,
  },
  {
    name: "yaml_unsafe_load_variants",
    reminder: YAML_LOAD,
    regex: /(?:\byaml\.unsafe_load|\.yaml_unsafe_load)\s*\(/,
  },
  {
    name: "pickle_wrapper_load",
    reminder: DESERIALIZATION,
    regex:
      /\bjoblib\.load\s*\(|\b(?:pd|pandas)\.read_pickle\s*\(|\.cloudpickle_load\s*\(|\b(?:np|numpy)\.load\s*\([^)\n]{0,200}allow_pickle\s*=\s*True/,
  },
];
