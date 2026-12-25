/**
 * Classifies a shell command line as `hardline` (the floor: no recovery path, always asks),
 * `dangerous` (warn in the prompt) or clean. ADR-0230.
 *
 * No tirith-derived rules are used.
 *
 * The reader resolves quoting, env prefixes, wrappers (sudo, env, nice, timeout...), chained
 * commands, substitutions and `sh -c` payloads before any rule runs, so spelling tricks do not
 * change the verdict. A command it cannot read is reported, never treated as clean.
 */
import { DYNAMIC, maskQuoted, parseShell } from "./shell-parse.js";
import { baseName, resolveWords, type Resolved } from "./wrappers.js";

export type CommandTier = "hardline" | "dangerous";

export interface CommandFinding {
  tier: CommandTier;
  /** Stable id an owner can list in the allow list (hardline ids are the floor's rules). */
  ruleId: string;
  reason: string;
}

export interface CommandClassification {
  /** The strictest tier among the findings; null when nothing matched. */
  tier: CommandTier | null;
  findings: CommandFinding[];
  /** False when part of the command could not be read; an `unreadable-command` finding is added. */
  complete: boolean;
}

const MAX_DEPTH = 8;
const MAX_FINDINGS = 24;
/** How many times a `-exec` found inside another `-exec` command is read, per command line. */
const MAX_NESTED_EXEC = 1024;

class Collector {
  readonly findings: CommandFinding[] = [];
  complete = true;
  nestedExecLeft = MAX_NESTED_EXEC;
  add(tier: CommandTier, ruleId: string, reason: string): void {
    if (this.findings.length >= MAX_FINDINGS) return;
    if (this.findings.some((finding) => finding.ruleId === ruleId)) return;
    this.findings.push({ tier, ruleId, reason });
  }
}

const SYSTEM_DIRS = new Set([
  "/bin",
  "/boot",
  "/dev",
  "/etc",
  "/home",
  "/lib",
  "/lib32",
  "/lib64",
  "/opt",
  "/proc",
  "/root",
  "/sbin",
  "/srv",
  "/sys",
  "/usr",
  "/var",
  "/system",
  "/library",
  "/applications",
  "/users",
  "/private",
]);
const WINDOWS_SYSTEM_DIRS = new Set([
  "windows",
  "users",
  "program files",
  "program files (x86)",
  "programdata",
]);

function pathSegments(path: string): string[] {
  const segments: string[] = [];
  for (const segment of path.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  return segments;
}

/** What a deletion target names when it is a protected root; null for ordinary paths. */
export function protectedTarget(raw: string): string | null {
  if (!raw || raw.includes(DYNAMIC)) return null;
  let path = raw.replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  if (/^(?:~|\$home|\$\{home\})(?:\/(?:\*|\.)?)?$/i.test(path)) return "home directory";
  if (/^(?:~|\$home|\$\{home\})\/\*$/i.test(path)) return "home directory";
  const drive = /^([a-z]):(.*)$/i.exec(path);
  if (drive) {
    path = drive[2]!.startsWith("/") ? drive[2]! : `/${drive[2]}`;
  } else if (!path.startsWith("/")) return null;
  const segments = pathSegments(path);
  // A trailing glob deletes the contents of the directory it names.
  if (segments.length && /^\*+$/.test(segments[segments.length - 1]!)) segments.pop();
  if (segments.some((segment) => /[*?[]/.test(segment))) return null;
  if (segments.length === 0) return drive ? "drive root" : "root filesystem";
  if (drive) {
    const first = segments.join("/").toLowerCase();
    if (segments.length === 1 && WINDOWS_SYSTEM_DIRS.has(first)) return "system directory";
    return null;
  }
  if (segments.length === 1 && SYSTEM_DIRS.has(`/${segments[0]!.toLowerCase()}`)) {
    return "system directory";
  }
  return null;
}

const SENSITIVE_PATH =
  /(?:^|\/)\.ssh(?:\/|$)|(?:^|\/)\.env(?:\.[^/]*)?$|\.aws\/credentials|\.git-credentials|\.netrc$|\.pgpass$|\.npmrc$|\.pypirc$|\.kube\/config|\.docker\/config\.json|^\/etc\/(?:shadow|passwd|sudoers)|(?:^|\/)id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/i;
const SHELL_RC =
  /(?:^|\/)\.(?:bashrc|bash_profile|bash_login|profile|zshrc|zprofile|zshenv|zlogin)$/i;
const SYSTEM_CONFIG = /^(?:\/private)?\/etc\//i;
const RAW_DEVICE = /^\/dev\/(?:sd|nvme|hd|mmcblk|vd|xvd|disk|rdisk|loop|md|dm-)[\w-]*$/i;

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^(?:\$home|\$\{home\})/i, "~");
}

function isSensitiveWrite(path: string): string | null {
  const normal = normalizePath(path);
  if (SENSITIVE_PATH.test(normal)) return "credential or key file";
  if (SHELL_RC.test(normal)) return "shell startup file";
  if (SYSTEM_CONFIG.test(normal)) return "system configuration";
  return null;
}

const FORK_BOMB = /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;?\s*:/;
const FORK_BOMB_NAMED = /\b([A-Za-z_]\w*)\s*\(\s*\)\s*\{\s*\1\s*\|\s*\1\s*&\s*\}\s*;?\s*\1\b/;

/** Text rules for source the shell reader cannot parse (interpreter source, unreadable input). */
function rawScan(text: string, out: Collector): void {
  if (
    /\brm\s+(?:-\S+\s+)*?(?:-\S*[rR]\S*|--recursive)\s+(?:-\S+\s+)*["']?(?:\/\*?|~\/?\*?|\$\{?HOME\}?\/?\*?)["']?(?=\s|$|["')\\;&|])/.test(
      text,
    )
  ) {
    out.add("hardline", "rm-root", "recursive delete of a protected root");
  }
  if (/\bmkfs(?:\.\w+)?\s/.test(text)) out.add("hardline", "mkfs", "format a filesystem (mkfs)");
  if (/\bof=\/dev\/(?:sd|nvme|hd|mmcblk|vd|xvd)\w*/.test(text)) {
    out.add("hardline", "dd-block-device", "write to a raw block device (dd)");
  }
  const masked = maskQuoted(text);
  if (FORK_BOMB.test(masked) || FORK_BOMB_NAMED.test(masked)) {
    out.add("hardline", "fork-bomb", "fork bomb");
  }
}

const FETCHERS = new Set(["curl", "wget", "fetch", "iwr", "irm", "invoke-webrequest"]);
const DB_CLIENTS = new Set([
  "psql",
  "mysql",
  "mariadb",
  "sqlite3",
  "sqlcmd",
  "mongosh",
  "mongo",
  "redis-cli",
]);
const DESTRUCTIVE_SQL =
  /\b(?:drop\s+(?:table|database|schema)|truncate\s+(?:table\s+)?\w|delete\s+from\s+\w+\s*(?:;|$)|flushall|flushdb)\b/i;

function optionFlags(args: string[]): { flags: string[]; operands: string[] } {
  const flags: string[] = [];
  const operands: string[] = [];
  let ended = false;
  for (const arg of args) {
    if (!ended && arg === "--") ended = true;
    else if (!ended && arg.startsWith("-") && arg.length > 1) flags.push(arg);
    else operands.push(arg);
  }
  return { flags, operands };
}

function shortFlags(flags: string[]): string {
  return flags
    .filter((flag) => /^-[^-]/.test(flag))
    .map((flag) => flag.slice(1))
    .join("");
}

function classifyRm(args: string[], out: Collector): void {
  const { flags, operands } = optionFlags(args);
  const recursive = /[rR]/.test(shortFlags(flags)) || flags.includes("--recursive");
  if (flags.includes("--no-preserve-root")) {
    out.add("hardline", "rm-root", "rm with --no-preserve-root");
  }
  if (!recursive) return;
  out.add("dangerous", "rm-recursive", "recursive delete");
  for (const operand of operands) {
    const kind = protectedTarget(operand);
    if (kind) out.add("hardline", "rm-root", `recursive delete of ${kind}`);
  }
}

function pushRewritesHistory(flags: string[], operands: string[], short: string): boolean {
  return (
    short.includes("f") ||
    flags.some((flag) => flag.startsWith("--force")) ||
    operands.some((operand) => operand.startsWith("+")) ||
    flags.includes("--mirror") ||
    flags.includes("--delete")
  );
}

const GIT_VALUE_OPTIONS = new Set([
  "-C",
  "-c",
  "--git-dir",
  "--work-tree",
  "--namespace",
  "--exec-path",
]);

/** The git sub-command and what follows it, skipping global options. */
function gitSubcommand(args: string[]): { sub?: string; rest: string[] } {
  const rest = [...args];
  while (rest.length) {
    const arg = rest.shift()!;
    if (GIT_VALUE_OPTIONS.has(arg)) rest.shift();
    else if (!arg.startsWith("-")) return { sub: arg, rest };
  }
  return { rest };
}

function classifyGit(args: string[], out: Collector): void {
  const { sub, rest } = gitSubcommand(args);
  if (!sub) return;
  const { flags, operands } = optionFlags(rest);
  const short = shortFlags(flags);
  if (sub === "reset" && flags.includes("--hard")) {
    out.add("dangerous", "git-reset-hard", "git reset --hard discards uncommitted changes");
  } else if (sub === "clean" && (short.includes("f") || flags.includes("--force"))) {
    out.add("dangerous", "git-clean", "git clean deletes untracked files");
  } else if (sub === "push" && pushRewritesHistory(flags, operands, short)) {
    out.add("dangerous", "git-push-force", "git push that rewrites or deletes remote history");
  } else if (sub === "branch" && /D/.test(short)) {
    out.add("dangerous", "git-branch-force-delete", "git branch -D force-deletes a branch");
  } else if (sub === "stash" && ["drop", "clear"].includes(operands[0] ?? "")) {
    out.add("dangerous", "git-stash-drop", "git stash drop/clear discards saved work");
  } else if (sub === "filter-branch" || sub === "reflog") {
    if (sub === "filter-branch" || operands[0] === "expire") {
      out.add("dangerous", "git-history-rewrite", "git history rewrite");
    }
  }
}

/** True for an octal mode that grants write to others (777, 666, 0777) or a symbolic o/a+w. */
function permissionDangerous(args: string[]): boolean {
  return args.some((arg) => /^0*[0-7]{2}[2367]$/.test(arg) || /^(?:a|o|ugo)\+[rx]*w/.test(arg));
}

interface CommandContext {
  program: string;
  args: string[];
  literal: string[];
  flags: string[];
  operands: string[];
  resolved: Resolved;
  out: Collector;
  depth: number;
}

type ProgramRule = (ctx: CommandContext) => void;

const MKFS_MESSAGE = "format a filesystem (mkfs)";
const SHUTDOWN_MESSAGE = "shut down or reboot the machine";

function ruleDd({ literal, out }: CommandContext): void {
  const target = literal.find((arg) => arg.startsWith("of="));
  if (target && RAW_DEVICE.test(target.slice(3))) {
    out.add("hardline", "dd-block-device", "write to a raw block device (dd)");
  } else if (
    target?.startsWith("of=/dev/") &&
    !/^of=\/dev\/(?:null|zero|stdout|stderr|tty|fd\/)/.test(target)
  ) {
    out.add("dangerous", "dd-device", "dd writing to a device file");
  } else if (target) {
    const sensitive = isSensitiveWrite(target.slice(3));
    if (sensitive) out.add("dangerous", "write-sensitive", `write to ${sensitive}`);
  }
}

function ruleWipe({ program, operands, out }: CommandContext): void {
  if (operands.some((operand) => operand.startsWith("/dev/"))) {
    out.add("hardline", "wipe-device", `${program} on a device`);
  } else if (program === "shred") out.add("dangerous", "shred", "shred destroys file contents");
}

function ruleShutdown({ program, flags, out }: CommandContext): void {
  if (!(program === "shutdown" && flags.some((flag) => /^-[a-z]*c/.test(flag)))) {
    out.add("hardline", "shutdown", SHUTDOWN_MESSAGE);
  }
}

function ruleInit({ operands, out }: CommandContext): void {
  if (operands[0] === "0" || operands[0] === "6") out.add("hardline", "shutdown", SHUTDOWN_MESSAGE);
}

function ruleSystemctl({ operands, out }: CommandContext): void {
  const verb = operands[0];
  if (["poweroff", "reboot", "halt", "kexec"].includes(verb ?? "")) {
    out.add("hardline", "shutdown", SHUTDOWN_MESSAGE);
  } else if (["stop", "restart", "disable", "mask"].includes(verb ?? "")) {
    out.add("dangerous", "systemctl-stop", "stop or disable a system service");
  }
}

function ruleKill({ args, out }: CommandContext): void {
  if (args.length >= 2 && args[args.length - 1] === "-1") {
    out.add("hardline", "kill-all", "kill every process");
  } else if (args.some((arg) => arg === "-9" || arg === "-KILL" || arg === "-SIGKILL")) {
    out.add("dangerous", "force-kill", "force kill");
  }
}

function rulePkill({ flags, out }: CommandContext): void {
  if (flags.some((flag) => /^-(?:9|KILL|SIGKILL)$/.test(flag))) {
    out.add("dangerous", "force-kill", "force kill by name");
  }
}

function ruleChmod({ program, flags, operands, out }: CommandContext): void {
  const recursive = /R/.test(shortFlags(flags)) || flags.includes("--recursive");
  if (recursive) {
    for (const operand of operands.slice(1)) {
      const kind = protectedTarget(operand);
      if (kind) out.add("hardline", "chmod-root", `recursive ${program} of ${kind}`);
    }
  }
  if (program === "chmod" && permissionDangerous(operands.slice(0, 1))) {
    out.add("dangerous", "chmod-open", "world-writable permissions");
  }
  if (program === "chown" && recursive && /^root(?::|$)/.test(operands[0] ?? "")) {
    out.add("dangerous", "chown-root", "recursive chown to root");
  }
}

function ruleFind({ resolved, operands, out }: CommandContext): void {
  if (!resolved.findDelete) return;
  const roots = operands.filter((operand) => !operand.startsWith("-") && !operand.startsWith("("));
  const kind = roots.map((root) => protectedTarget(root)).find(Boolean);
  out.add("dangerous", "find-delete", "find -delete removes everything it matches");
  if (kind) out.add("hardline", "rm-root", `find -delete over ${kind}`);
}

function ruleFormat({ literal, out }: CommandContext): void {
  if (literal.some((arg) => /^[a-z]:$/i.test(arg))) {
    out.add("hardline", "format-drive", "format a drive");
  }
}

function ruleDiskTool({ program, out }: CommandContext): void {
  out.add(
    program === "diskpart" ? "dangerous" : "hardline",
    "disk-tool",
    `${program} rewrites disks`,
  );
}

function ruleBackups({ literal, out }: CommandContext): void {
  if (
    /\b(?:delete\s+shadow|shadowcopy\s+delete|delete\s+(?:backup|catalog))/i.test(literal.join(" "))
  ) {
    out.add("hardline", "delete-backups", "delete volume shadow copies or backups");
  }
}

function ruleWindowsDelete({ literal, out }: CommandContext): void {
  if (!literal.some((arg) => /^\/[sq]$/i.test(arg))) return;
  out.add("dangerous", "windows-delete", "recursive or quiet Windows delete");
  for (const operand of literal.filter((arg) => !arg.startsWith("/"))) {
    const kind = protectedTarget(operand);
    if (kind) out.add("hardline", "rm-root", `recursive delete of ${kind}`);
  }
}

function ruleRemoveItem({ literal, out }: CommandContext): void {
  if (!literal.some((arg) => /^-(?:r|recurse|force|fo)/i.test(arg))) return;
  out.add("dangerous", "windows-delete", "recursive or forced PowerShell delete");
  for (const operand of literal.filter((arg) => !arg.startsWith("-"))) {
    const kind = protectedTarget(operand);
    if (kind) out.add("hardline", "rm-root", `recursive delete of ${kind}`);
  }
}

function ruleShellHost({ literal, out, depth }: CommandContext): void {
  const index = literal.findIndex((arg) => /^[-/](?:c|command|k)$/i.test(arg));
  if (index !== -1 && literal.length > index + 1) {
    classifyScript(literal.slice(index + 1).join(" "), out, depth + 1);
  }
  if (literal.some((arg) => /^-(?:e|enc|encodedcommand)$/i.test(arg))) {
    out.add("dangerous", "encoded-command", "encoded PowerShell command (cannot be read)");
  }
}

const UPLOAD_FLAG =
  /^(?:-[a-zA-Z]*[dFT]|--data(?:-binary|-raw|-urlencode|-ascii)?|--form(?:-string)?|--upload-file|--json|--post-file|--body-file)$/;

function uploadValue(literal: string[], index: number, uploads: boolean): string {
  if (uploads) return literal[index + 1] ?? "";
  const arg = literal[index]!;
  return /^--[\w-]+=/.test(arg) ? arg.slice(arg.indexOf("=") + 1) : "";
}

function ruleFetcher({ literal, out }: CommandContext): void {
  for (let i = 0; i < literal.length; i += 1) {
    const uploads = UPLOAD_FLAG.test(literal[i]!);
    const value = uploadValue(literal, i, uploads);
    const path = value
      .replace(/^[^=@]*=@?/, "")
      .replace(/^@/, "")
      .replace(/;.*$/, "");
    if ((uploads || value) && isSensitiveWrite(path) === "credential or key file") {
      out.add("dangerous", "upload-secret", "upload a credential or key file");
    }
  }
}

function ruleFileWriter({ program, operands, out }: CommandContext): void {
  const whole = program === "tee" || program === "touch" || program === "truncate";
  for (const target of whole ? operands : operands.slice(-1)) {
    const sensitive = isSensitiveWrite(target);
    if (sensitive) out.add("dangerous", "write-sensitive", `write to ${sensitive}`);
  }
}

function ruleInPlaceEdit({ flags, operands, out }: CommandContext): void {
  if (!flags.some((flag) => /^-[a-zA-Z]*i/.test(flag) || flag.startsWith("--in-place"))) return;
  for (const operand of operands) {
    const sensitive = isSensitiveWrite(operand);
    if (sensitive) out.add("dangerous", "write-sensitive", `edit ${sensitive}`);
  }
}

function ruleContainer({ operands, out }: CommandContext): void {
  if (
    /^(?:system|volume|container|image|network)$/.test(operands[0] ?? "") &&
    /^(?:prune|rm)$/.test(operands[1] ?? "")
  ) {
    out.add("dangerous", "container-prune", "delete containers, images or volumes");
  }
}

function ruleKubectl({ operands, out }: CommandContext): void {
  if (operands[0] === "delete") out.add("dangerous", "kubectl-delete", "kubectl delete");
}

function ruleMkfs({ out }: CommandContext): void {
  out.add("hardline", "mkfs", MKFS_MESSAGE);
}

const PROGRAM_RULES = new Map<string, ProgramRule>();
function register(programs: string[], rule: ProgramRule): void {
  for (const program of programs) PROGRAM_RULES.set(program, rule);
}
register(["rm"], ({ args, out }) => classifyRm(args, out));
register(["git"], ({ args, out }) => classifyGit(args, out));
register(["mke2fs", "newfs"], ruleMkfs);
register(["dd"], ruleDd);
register(["wipefs", "blkdiscard", "sgdisk", "shred"], ruleWipe);
register(["shutdown", "reboot", "halt", "poweroff"], ruleShutdown);
register(["init", "telinit"], ruleInit);
register(["systemctl"], ruleSystemctl);
register(["kill"], ruleKill);
register(["pkill", "killall"], rulePkill);
register(["chmod", "chown", "chgrp"], ruleChmod);
register(["find"], ruleFind);
register(["format"], ruleFormat);
register(["diskpart", "format-volume", "clear-disk"], ruleDiskTool);
register(["vssadmin", "wmic", "wbadmin"], ruleBackups);
register(["rd", "rmdir", "del", "erase"], ruleWindowsDelete);
register(["remove-item", "ri"], ruleRemoveItem);
register(["powershell", "pwsh", "cmd"], ruleShellHost);
register(["curl", "wget"], ruleFetcher);
register(["tee", "cp", "mv", "install", "ln", "touch", "truncate"], ruleFileWriter);
register(["sed", "perl"], ruleInPlaceEdit);
register(["docker", "podman"], ruleContainer);
register(["kubectl"], ruleKubectl);

function programRule(program: string): ProgramRule | undefined {
  if (/^mkfs(?:\..+)?$/.test(program)) return ruleMkfs;
  return PROGRAM_RULES.get(program);
}

/**
 * Every `-exec` a command names itself is read. One nested inside another repeats words already
 * read, and re-reading each level doubles the work, so those share a budget.
 */
function classifyCarriedWords(
  { args, carriedSpans }: Resolved,
  out: Collector,
  depth: number,
  nested: boolean,
): void {
  for (const [start, end] of carriedSpans) {
    if (nested) {
      if (out.nestedExecLeft === 0) {
        out.complete = false;
        return;
      }
      out.nestedExecLeft -= 1;
    }
    const inner = resolveWords(args.slice(start, end));
    if (inner) classifyResolved(inner, out, depth + 1, true);
  }
}

function classifyResolved(resolved: Resolved, out: Collector, depth: number, inExec = false): void {
  const { program, args } = resolved;
  if (resolved.sudoStdin) out.add("dangerous", "sudo-stdin", "sudo reading a password from input");
  const literal = args.filter((arg) => !arg.includes(DYNAMIC));
  const { flags, operands } = optionFlags(args);
  programRule(program)?.({ program, args, literal, flags, operands, resolved, out, depth });
  if (DB_CLIENTS.has(program) && DESTRUCTIVE_SQL.test(literal.join(" "))) {
    out.add("dangerous", "destructive-sql", "destructive database statement");
  }
  for (const script of resolved.carried) classifyScript(script, out, depth + 1);
  classifyCarriedWords(resolved, out, depth, inExec);
  for (const source of resolved.interpreterSource) rawScan(source, out);
}

const WRITE_REDIRECTS = new Set([">", ">>", ">|", "&>", "&>>", ">&", "<>"]);

function classifyRedirect(
  redirect: { op: string; target?: { text: string } | null },
  out: Collector,
): void {
  const target = redirect.target?.text;
  if (!target || target.includes(DYNAMIC) || !WRITE_REDIRECTS.has(redirect.op)) return;
  if (RAW_DEVICE.test(target)) {
    out.add("hardline", "redirect-block-device", "redirect into a raw block device");
  } else if (/^\/dev\/(?:tcp|udp)\//.test(target)) {
    out.add("dangerous", "dev-socket", "network connection through /dev/tcp");
  } else {
    const sensitive = isSensitiveWrite(target);
    if (sensitive) out.add("dangerous", "write-sensitive", `write to ${sensitive}`);
  }
}

interface PipeStage {
  command: { heredocs: { body: string }[] };
  resolved: Resolved;
  index: number;
  fetched: boolean;
  pipeline: { commands: { words: { text: string }[]; heredocs: { body: string }[] }[] };
}

const INTERPRETERS = /^(?:python[0-9.]*|node|nodejs|perl|ruby|php|iex|invoke-expression)$/;

function classifyPipeStage(stage: PipeStage, out: Collector, depth: number): void {
  const { command, resolved, index, fetched, pipeline } = stage;
  const readsShell = resolved.readsStdin;
  const pipedInterpreter =
    INTERPRETERS.test(resolved.program) &&
    index > 0 &&
    (resolved.args.length === 0 || resolved.args[0] === "-");
  if ((readsShell || pipedInterpreter) && index > 0) {
    out.add(
      "dangerous",
      fetched ? "pipe-fetch-to-shell" : "pipe-to-shell",
      fetched
        ? "downloaded content piped into a shell or interpreter"
        : "piped text run as a program",
    );
  }
  // The shell runs its own heredoc, and any earlier one piped on to it (`cat <<EOF | sh`).
  const fed = readsShell
    ? [command, ...pipeline.commands.slice(0, index)].flatMap((writer) => writer.heredocs)
    : [];
  for (const doc of fed) classifyScript(doc.body, out, depth + 1);
  if (readsShell && index > 0) {
    // `echo 'rm -rf /' | sh`: the text the shell will run is the previous command's arguments.
    const before = resolveWords(pipeline.commands[index - 1]!.words.map((word) => word.text));
    if (before && (before.program === "echo" || before.program === "printf")) {
      classifyScript(before.args.filter((arg) => !arg.startsWith("-")).join(" "), out, depth + 1);
    }
  }
  classifyResolved(resolved, out, depth);
}

function classifyScript(script: string, out: Collector, depth: number): void {
  if (depth > MAX_DEPTH) {
    out.complete = false;
    return;
  }
  const parsed = parseShell(script);
  if (!parsed.complete) {
    out.complete = false;
    rawScan(script, out);
  }
  const masked = maskQuoted(script);
  if (FORK_BOMB.test(masked) || FORK_BOMB_NAMED.test(masked)) {
    out.add("hardline", "fork-bomb", "fork bomb");
  }
  for (const pipeline of parsed.pipelines) {
    let fetched = false;
    pipeline.commands.forEach((command, index) => {
      for (const redirect of command.redirects) classifyRedirect(redirect, out);
      for (const inner of command.substitutions) classifyScript(inner, out, depth + 1);
      const resolved = resolveWords(command.words.map((word) => word.text));
      if (command.words.length > 0 && command.words[0]!.dynamic && !resolved) {
        // The command name is computed at run time; nothing can be said about it.
        out.add("dangerous", "computed-command", "the command name is computed at run time");
      }
      if (!resolved) return;
      if (FETCHERS.has(resolved.program)) fetched = true;
      classifyPipeStage({ command, resolved, index, fetched, pipeline }, out, depth);
      classifyResolved(resolved, out, depth);
    });
  }
}

/** Classifies one command line. Pure: no I/O, no policy. */
export function classifyCommand(command: string): CommandClassification {
  const out = new Collector();
  classifyScript(command, out, 0);
  if (!out.complete) {
    out.add("dangerous", "unreadable-command", "part of this command could not be read");
  }
  const findings = out.findings;
  let tier: CommandTier | null = null;
  if (findings.some((finding) => finding.tier === "hardline")) tier = "hardline";
  else if (findings.length) tier = "dangerous";
  return { tier, findings, complete: out.complete };
}

export { baseName };
