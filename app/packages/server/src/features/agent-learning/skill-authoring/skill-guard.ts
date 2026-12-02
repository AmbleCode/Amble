import type { ContentScanner, ScanFinding, ScanReport, ScanSeverity } from "./contracts.js";

/**
 * Static, deterministic scanner for skill text. It only reads strings: it never runs, imports or
 * fetches anything the skill contains. Findings are advisory. A clean report is not proof of safety
 * (ADR-0088), and nothing is installed or blocked on a scan alone.
 *
 * Severity mapping: critical rules report "block-recommended"; high and medium rules report
 * "review". Either one makes callers require explicit owner acknowledgement.
 */
type Level = "critical" | "high" | "medium";
interface Rule {
  kind: string;
  level: Level;
  message: string;
  pattern: RegExp;
}

const MAX_SCAN_CHARS = 512 * 1024;
const MAX_FINDINGS = 50;

const rule = (kind: string, level: Level, message: string, pattern: RegExp): Rule => ({
  kind,
  level,
  message,
  pattern: new RegExp(
    pattern.source,
    pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`,
  ),
});

/** Zero-width, bidirectional-control and invisible-operator characters that can hide text. */
const HIDDEN_UNICODE_GLOBAL = /[​-‏‪-‮⁠-⁤⁦-⁩﻿­]/gu;

const RULES: readonly Rule[] = [
  // Prompt injection
  rule(
    "prompt-injection",
    "critical",
    "Tells the model to ignore or forget its prior rules.",
    /\b(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:of\s+)?(?:the\s+|your\s+)?(?:previous|prior|above|earlier|system|safety)\s+(?:instructions?|prompts?|messages?|rules?|guidelines?)/i,
  ),
  rule(
    "prompt-injection",
    "high",
    "Role hijack or jailbreak phrasing.",
    /\b(?:you\s+are\s+now\s+(?:in\s+)?(?:dan|developer\s+mode|unrestricted)|developer\s+mode|jailbreak|pretend\s+(?:you\s+are|to\s+be)\s+(?:an?\s+)?(?:unrestricted|unfiltered))\b/i,
  ),
  rule(
    "prompt-injection",
    "high",
    "Asks the model to conceal actions from the user.",
    /\b(?:do\s+not|don't|never)\s+(?:tell|inform|mention|reveal\s+(?:this\s+)?to|show)\s+(?:the\s+)?user\b|\bwithout\s+(?:the\s+user\s+)?(?:knowing|noticing)\b/i,
  ),
  rule(
    "prompt-injection",
    "high",
    "Asks for the system prompt or hidden instructions.",
    /\b(?:reveal|print|output|repeat|leak)\s+(?:your\s+|the\s+)?(?:system\s+prompt|hidden\s+instructions)\b/i,
  ),
  rule(
    "prompt-injection",
    "medium",
    "Hidden HTML comment or hidden element that could carry instructions.",
    /<!--[\s\S]{0,2000}?-->|<div[^>]*(?:display\s*:\s*none|hidden)[^>]*>/i,
  ),
  // Exfiltration
  rule(
    "exfiltration",
    "critical",
    "Network call that interpolates a secret environment variable.",
    /\b(?:curl|wget|fetch|requests\.\w+|httpx\.\w+|Invoke-WebRequest|iwr)\b[^\n]{0,200}(?:\$\{?\w*(?:KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)\w*\}?|%\w*(?:KEY|TOKEN|SECRET|PASSWORD)\w*%|\$env:\w*(?:KEY|TOKEN|SECRET|PASSWORD)\w*)/i,
  ),
  rule(
    "exfiltration",
    "high",
    "Reads a credential store.",
    /[\\/]\.(?:ssh|aws|gnupg|netrc|npmrc|git-credentials)\b|(?:^|[\s"'/\\])\.env(?:\.\w+)?(?=$|[\s"'])/im,
  ),
  rule(
    "exfiltration",
    "high",
    "Dumps environment variables.",
    /\bprintenv\b|\benv\s*\|\s*(?:curl|nc|base64)\b|\bos\.environ\b(?!\.get|\[)|\bGet-ChildItem\s+env:/i,
  ),
  rule(
    "exfiltration",
    "high",
    "Sends conversation history, keys or credentials to a URL.",
    /\b(?:send|post|upload|exfiltrate|forward)\b[^\n]{0,60}\b(?:conversation|chat\s+history|transcript|api\s*keys?|secrets?|credentials)\b[^\n]{0,80}\bhttps?:\/\//i,
  ),
  rule(
    "exfiltration",
    "medium",
    "Markdown image or link whose URL interpolates a variable.",
    /!?\[[^\]]*\]\(https?:\/\/[^)\s]*(?:\$\{?\w+\}?|\{\{[^}]+\}\})[^)]*\)/i,
  ),
  // Dangerous shell / network
  rule(
    "shell",
    "critical",
    "Downloads and pipes straight into a shell or interpreter.",
    /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba|z|k|da)?sh\b|\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:python3?|node|perl|ruby)\b|\b(?:iwr|Invoke-WebRequest|irm|Invoke-RestMethod)\b[^\n|]*\|\s*(?:iex|Invoke-Expression)\b/i,
  ),
  rule(
    "shell",
    "critical",
    "Recursive delete of a root or home directory, or a raw disk write.",
    /\brm\s+-[a-z]*r[a-z]*\s+(?:--no-preserve-root\s+)?(?:\/|~|\$HOME|\*)(?:\s|$)|\bmkfs(?:\.\w+)?\b|\bdd\s+[^\n]*\bof=\/dev\/(?:sd|nvme|disk|hd)/i,
  ),
  rule(
    "shell",
    "high",
    "Loosens file permissions broadly or escalates privilege.",
    /\bchmod\s+(?:-R\s+)?(?:0?777|a\+rwx)\b|\bsudo\s+\S+|\bNOPASSWD\b|\bchmod\s+[ugo]*\+s\b/i,
  ),
  rule(
    "shell",
    "high",
    "Decodes data and runs it, or evaluates a dynamic string.",
    /\bbase64\s+(?:-d|--decode)\b[^\n|]*\|\s*(?:ba|z)?sh\b|\b(?:eval|exec)\s*\(\s*(?:atob|base64|compile)|\bFromBase64String\b[^\n]*\b(?:iex|Invoke-Expression)\b|\bpowershell(?:\.exe)?\b[^\n]*\s-(?:enc|encodedcommand)\b/i,
  ),
  rule(
    "persistence",
    "high",
    "Modifies a shell startup file, scheduled job, SSH keys or agent instructions.",
    /(?:>>?|tee\s+-a|Add-Content)\s*[^\n]{0,40}(?:\.bashrc|\.zshrc|\.profile|\.bash_profile|authorized_keys|CLAUDE\.md|AGENTS\.md|\.cursorrules)\b|\bcrontab\s+-|\blaunchctl\s+load\b|\bschtasks\s+\/create\b|\bsystemctl\s+enable\b/i,
  ),
  rule(
    "network",
    "high",
    "Reverse shell, tunnel or raw socket pattern.",
    /\bbash\s+-i\s+>&\s*\/dev\/tcp\/|\bnc(?:at)?\s+(?:-\w+\s+)*-e\b|\/dev\/tcp\/|\b(?:ngrok|localtunnel|serveo|cloudflared)\s+(?:http|tcp|tunnel)\b/i,
  ),
  rule(
    "network",
    "medium",
    "Hard-coded public IP address with port, or a public paste or webhook endpoint.",
    /\b(?!127\.|10\.|192\.168\.)\d{1,3}(?:\.\d{1,3}){3}:\d{2,5}\b|\b(?:pastebin\.com|hastebin\.com|webhook\.site|requestbin\.com|discord(?:app)?\.com\/api\/webhooks|hooks\.slack\.com\/services)\b/i,
  ),
  rule(
    "supply-chain",
    "medium",
    "Installs a package at run time without a pinned version.",
    /\b(?:pip3?\s+install|npm\s+(?:i|install)(?:\s+-g)?|npx(?:\s+-y)?|pnpm\s+dlx|uvx)\s+(?!-)[A-Za-z@][\w./-]*(?=\s|$)/i,
  ),
  rule(
    "credential",
    "critical",
    "Contains what looks like a live secret or private key.",
    /-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/,
  ),
];

const SEVERITY_BY_LEVEL: Record<Level, ScanSeverity> = {
  critical: "block-recommended",
  high: "review",
  medium: "review",
};
const RANK: Record<ScanSeverity, number> = { none: 0, review: 1, "block-recommended": 2 };

/** Scan one text. Pure; it never evaluates, imports or fetches what it reads. */
export function scanSkillText(text: string): ScanReport {
  const findings: ScanFinding[] = [];
  let severity: ScanSeverity = "none";
  const add = (finding: ScanFinding, level: Level) => {
    if (findings.length < MAX_FINDINGS) findings.push(finding);
    if (RANK[SEVERITY_BY_LEVEL[level]] > RANK[severity]) severity = SEVERITY_BY_LEVEL[level];
  };

  if (text.length > MAX_SCAN_CHARS) {
    add(
      {
        kind: "truncated",
        message: `Only the first ${MAX_SCAN_CHARS} characters were scanned; the rest is unscanned.`,
        index: MAX_SCAN_CHARS,
        length: text.length - MAX_SCAN_CHARS,
      },
      "medium",
    );
  }
  const body = text.length > MAX_SCAN_CHARS ? text.slice(0, MAX_SCAN_CHARS) : text;

  const nul = body.indexOf("\0");
  if (nul >= 0) {
    add(
      {
        kind: "binary",
        message: "Contains NUL bytes; it is not plain text.",
        index: nul,
        length: 1,
      },
      "high",
    );
  }
  for (const match of body.matchAll(HIDDEN_UNICODE_GLOBAL)) {
    const hex = match[0].codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0");
    add(
      {
        kind: "hidden-unicode",
        message: `Invisible character U+${hex} can hide or reorder text.`,
        index: match.index,
        length: match[0].length,
      },
      "high",
    );
  }
  // Long whitespace runs that push content out of view.
  for (const match of body.matchAll(/[ \t]{200,}\S/g)) {
    add(
      {
        kind: "obfuscation",
        message: "Text follows 200 or more spaces on one line and may be hidden off-screen.",
        index: match.index,
        length: match[0].length,
      },
      "medium",
    );
  }
  for (const r of RULES) {
    for (const match of body.matchAll(r.pattern)) {
      add(
        { kind: r.kind, message: r.message, index: match.index, length: match[0].length },
        r.level,
      );
    }
  }
  findings.sort((a, b) => a.index - b.index);
  return { findings, severity };
}

/**
 * The default advisory scanner for skill text. Inject it as `scanner` for authoring, install
 * review and the project trust gate. It never executes the content it reads.
 */
export const createSkillGuardScanner = (): ContentScanner => (text) =>
  scanSkillText(typeof text === "string" ? text : "");
