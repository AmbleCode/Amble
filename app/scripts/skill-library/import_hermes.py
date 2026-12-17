#!/usr/bin/env python3
"""Build app/skill-library from a checkout of NousResearch/hermes-agent (MIT).

usage: python -I -X utf8 import_hermes.py <hermes-checkout> <commit> <output-dir>

The output directory is replaced. The result is deterministic: to take a newer
upstream, re-run it against the new commit and review the diff, including every
new skill's licence, before committing.
"""
import json
import os
import re
import shutil
import sys

# Held back entirely. The reasons are printed into NOTICE.md.
EXCLUDED = {
    "security/godmode": (
        "A kit for jailbreaking hosted models. Its prompt templates come from G0DM0D3 and "
        "L1B3RT4S, both AGPL-3.0, so the MIT label does not cover them, and its purpose is "
        "bypassing model providers' safety systems."
    ),
    "security/unbroker": (
        "Its data-broker records are adapted from the Big-Ass Data Broker Opt-Out List, "
        "CC BY-NC-SA 4.0. Amble is distributed commercially, so the non-commercial term "
        "rules out shipping them, and the skill does not work without them."
    ),
    "creative/claude-design": (
        "Owner's decision. It declares MIT but says it is adapted from Claude Design's prompts, "
        "and that provenance could not be confirmed."
    ),
    "mlops/obliteratus": (
        "Owner's decision. Its purpose is removing refusal behaviour from open-weight models."
    ),
    "autonomous-ai-agents/hermes-agent": (
        "A guide to running Hermes Agent. Amble ships its own guide as the `amble` and "
        "`amble-help` skills."
    ),
    "mcp/mcp-oauth-remote-gateway": (
        "Writes sign-in tokens into Hermes Agent's own files. Amble signs in to MCP apps from "
        "Settings > Connections."
    ),
    "productivity/teams-meeting-pipeline": (
        "A front end for a Hermes Agent plugin. Nothing in it runs without Hermes."
    ),
}

# Lines in included skills that send the agent to an excluded one. Each must match exactly once,
# after adaptation, so an upstream change to any of them is noticed.
FIXUPS = {
    # Placeholder home paths that the release audit would read as a developer's own.
    "lambda-labs/references/troubleshooting.md": [
        ("/nfs/storage/dataset /home/ubuntu/dataset", "/nfs/storage/dataset ~/dataset"),
        ("rsync -av /home/ubuntu/outputs/", "rsync -av ~/outputs/"),
    ],
    "qmd/SKILL.md": [
        ("<key>StandardOutPath</key>\n  <string>/Users/YOU/", "<key>StandardOutPath</key>\n  <string>/Users/me/"),
        ("<key>StandardErrorPath</key>\n  <string>/Users/YOU/", "<key>StandardErrorPath</key>\n  <string>/Users/me/"),
    ],
    "design-md/SKILL.md": [(
        "instead. For *process and taste* when designing a one-off HTML artifact\n"
        "from scratch (prototype, deck, landing page, component lab), use\n"
        "`claude-design`. This skill is for the *formal spec file* itself.",
        "instead. This skill is for the *formal spec file* itself.",
    )],
    "dynamic-workflow/SKILL.md": [(
        "for serial chains. For a refactor or fix campaign on hermes-agent itself, load\n"
        "`hermes-agent` (the dev workflow) alongside; this skill owns the fan-out shape.",
        "for serial chains.",
    )],
    "meeting-action-items/SKILL.md": [
        (" `teams-meeting-pipeline` can retrieve Teams artifacts; this skill begins", " This skill begins"),
        ("(use `teams-meeting-pipeline` or the relevant connector first)", "(use the relevant connector first)"),
    ],
    "openhands/SKILL.md": [
        (", `hermes-agent` (Amble subagents via `delegate_task`).", "."),
    ],
    "popular-web-designs/SKILL.md": [(
        "- **`claude-design`** — use for the design *process and taste* (scoping a brief,\n"
        "  producing variants, verifying a local HTML artifact, avoiding AI-design slop).\n"
        "  Pair it with this skill when the user wants a thoughtfully-designed page styled\n"
        "  after a known brand: `claude-design` drives the workflow, this skill supplies\n"
        "  the visual vocabulary.\n",
        "",
    )],
    "sketch/SKILL.md": [(
        "- User wants a production component — use `claude-design` or build it properly\n"
        "- User wants a polished one-off HTML artifact (landing page, deck) — `claude-design`\n",
        "- User wants a production component or a polished one-off HTML artifact — build it properly\n",
    )],
}

# Skill shipped, listed files left out. Paths are relative to the skill folder.
DROPPED_FILES = {
    "research-paper-writing": (
        re.compile(r"^templates/(aaai2026|acl|colm2025|iclr2026|icml2026|neurips2025)/"),
        "Conference LaTeX kits (style files and sample PDFs). Several state no licence and "
        "natbib.sty may not be distributed without its source. Download them from each conference.",
    ),
    "unsloth": (
        re.compile(r"^references/(llms-full|llms-txt|llms)\.md$"),
        "A scrape of docs.unsloth.ai with no stated licence. Read the docs online.",
    ),
}

# Hermes-only upstream, rewritten for Amble. The replacement folder in amble/<name>/ is shipped
# as is, instead of the upstream files.
REWRITTEN = {
    "creative/kanban-video-orchestrator": "video-production-team",
    "devops/hermes-s6-container-supervision": "amble-docker",
    "software-development/hermes-agent-skill-authoring": "amble-skill-authoring",
    "software-development/inspecting-hermes-desktop-dom": "inspecting-amble-desktop",
}
REPLACEMENTS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "amble")

TOOLS = {
    "terminal": "your shell or command tool",
    "process": "your background-command tool",
    "execute_code": "your shell, running a short script",
    "read_file": "your file read tool",
    "write_file": "your file write tool",
    "patch": "your file edit tool",
    "search_files": "your file search tool",
    "web_search": "your web search tool",
    "web_extract": "your web fetch tool",
    "browser_exec": "Amble's `browser_*` tools, or another browser tool you have",
    "vision_analyze": "your image viewing tool",
    "video_analyze": "frames extracted with ffmpeg, then your image viewing tool",
    "image_generate": "an image generation tool, if this session has one; otherwise tell the user",
    "text_to_speech": "a speech tool, if this session has one; otherwise tell the user",
    "delegate_task": "a sub-agent (Amble's `create_agent`, or your own agent tool)",
    "cronjob": "an Amble schedule (`create_schedule`)",
    "send_message": "a reply to the user",
    "clarify": "a question to the user",
    "todo": "your task list tool",
    "memory": "your memory tool",
    "session_search": "a search of earlier chats, if this session has one",
    "computer_use": "Amble's `desktop_*` tools, if this session has them",
    "skill_view": "reading the named skill's SKILL.md or file",
    "skills_list": "listing the skills folder",
    "skill_manage": "editing the skill's files, after the user agrees",
}

SKIP_DIRS = {"tests", "__pycache__", ".pytest_cache", "node_modules"}
SKIP_FILES = {".gitignore", "pytest.ini"}
SCRIPT_EXT = {".py", ".sh", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".ps1"}
KEEP_KEYS = ("name", "description", "version", "author", "license", "platforms")
FRONTMATTER = re.compile(r"\A---\r?\n(.*?)\n---[ \t]*\r?\n", re.S)


def scalar(frontmatter, key):
    match = re.search(rf"^{key}:[ \t]*(.*)$", frontmatter, re.M)
    if not match:
        return ""
    value = match.group(1).strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "'\"":
        value = value[1:-1]
    return value


def adapt_paths(text, names):
    def installed(match):
        parts = match.group(2).split("/")
        for index, part in enumerate(parts):
            if part in names:
                return match.group(1) + ".agents/skills/" + "/".join(parts[index:])
        return match.group(0)

    text = re.sub(r"(~/|\$HOME/|\$\{HOME\}/)\.hermes/skills/([\w./-]+)", installed, text)
    text = re.sub(
        r"\$\{HERMES_HOME:-(?:~|\$HOME)/\.hermes\}/skills/([\w./-]+)",
        lambda m: installed(re.match(r"(~/)(.*)", "~/" + m.group(1))).replace("~/", "$HOME/", 1),
        text,
    )
    text = re.sub(r"(~|\$HOME|\$\{HOME\})/\.hermes\b", r"\1/.amble/skill-data", text)
    text = re.sub(r"""(["'])\.hermes(["'])""", r"\1.amble/skill-data\2", text)
    text = text.replace("HERMES_", "AMBLE_SKILL_")
    return text


def adapt_prose(text):
    text = re.sub(
        r"`?hermes skills install (?:official/)?(?:[\w.-]+/)*([\w.-]+)`?",
        r"Settings > Skills > Skill library > \1",
        text,
    )
    text = re.sub(r"\bHermes[- ]native\b", "Amble-native", text)
    text = re.sub(r"\bHermes Agent\b", "Amble", text)
    text = re.sub(r"\bHermes\b", "Amble", text)
    return text


def amble_note(text, upstream_path):
    used = [t for t in TOOLS if re.search(rf"`{t}`|\b{t}\(", text)]
    lines = [
        "> **Running in Amble.** Adapted from Hermes Agent by Nous Research "
        f"(`{upstream_path}`)."
    ]
    if used:
        lines.append(
            "> This skill was written with another agent's tool names. Use your own equivalents:"
        )
        lines += [f"> - `{t}`: {TOOLS[t]}" for t in used]
    if re.search(r"\bhermes (config|cron|gateway|setup|auth|tools|send|profile|kanban|mcp|chat)\b", text):
        lines.append(
            "> Steps that run the `hermes` command need Hermes Agent installed. "
            "Skip them or use the matching Amble setting."
        )
    return "\n".join(lines) + "\n\n"


def main(source, commit, output):
    found = []
    for top, group in (("skills", "built-in"), ("optional-skills", "optional")):
        for folder, dirs, files in os.walk(os.path.join(source, top)):
            dirs.sort()
            if "SKILL.md" in files:
                rel = os.path.relpath(folder, os.path.join(source, top)).replace(os.sep, "/")
                found.append((top, group, rel, folder))
    counts = {g: sum(1 for f in found if f[1] == g) for g in ("built-in", "optional")}
    print(f"upstream skills: {len(found)} {counts}")

    included = [f for f in found if f[2] not in EXCLUDED]
    if len(found) - len(included) != len(EXCLUDED):
        sys.exit("an EXCLUDED path no longer exists upstream; review before continuing")
    if set(REWRITTEN) - {f[2] for f in included}:
        sys.exit("a REWRITTEN path no longer exists upstream; review before continuing")
    included = [
        (top, group, rel, os.path.join(REPLACEMENTS, REWRITTEN[rel]) if rel in REWRITTEN else folder)
        for top, group, rel, folder in included
    ]

    meta = {}
    for _, _, rel, folder in included:
        with open(os.path.join(folder, "SKILL.md"), encoding="utf-8") as handle:
            match = FRONTMATTER.match(handle.read())
        if not match:
            sys.exit(f"{rel}: no frontmatter")
        name = scalar(match.group(1), "name")
        if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,99}", name) or name in meta:
            sys.exit(f"{rel}: unusable or duplicate name {name!r}")
        meta[name] = match.group(1)
    names = set(meta)

    if os.path.isdir(output):
        shutil.rmtree(output)
    os.makedirs(output)

    index = []
    unapplied = {(path, old) for path, edits in FIXUPS.items() for old, _ in edits}
    for top, group, rel, folder in included:
        with open(os.path.join(folder, "SKILL.md"), encoding="utf-8") as handle:
            frontmatter = FRONTMATTER.match(handle.read()).group(1)
        name = scalar(frontmatter, "name")
        rewritten = rel in REWRITTEN
        has_scripts = False
        for current, dirs, files in os.walk(folder):
            dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
            for filename in sorted(files):
                path = os.path.join(current, filename)
                inner = os.path.relpath(path, folder).replace(os.sep, "/")
                if filename in SKIP_FILES or os.path.islink(path):
                    continue
                if name in DROPPED_FILES and DROPPED_FILES[name][0].search(inner):
                    continue
                if os.path.splitext(filename)[1].lower() in SCRIPT_EXT:
                    has_scripts = True
                target = os.path.join(output, name, *inner.split("/"))
                os.makedirs(os.path.dirname(target), exist_ok=True)
                with open(path, "rb") as handle:
                    data = handle.read()
                is_licence = re.match(r"(?i)(licen[sc]e|copying|notice)", filename)
                try:
                    text = data.decode("utf-8")
                except UnicodeDecodeError:
                    text = None
                if text is not None and rewritten:
                    data = text.replace("\r\n", "\n").encode("utf-8")
                elif text is not None and not is_licence:
                    text = text.replace("\r\n", "\n")
                    body_start = 0
                    header = ""
                    if inner == "SKILL.md":
                        body_start = FRONTMATTER.match(text).end()
                        kept = []
                        for key in KEEP_KEYS:
                            line = re.search(rf"^{key}:.*$", frontmatter, re.M)
                            if not line:
                                continue
                            value = line.group(0)
                            if key == "description":
                                value = adapt_prose(value)
                            kept.append(value)
                        header = "---\n" + "\n".join(kept) + "\n---\n\n"
                    body = text[body_start:]
                    body = adapt_paths(body, names)
                    if filename.lower().endswith(".md"):
                        body = adapt_prose(body)
                    for old, new in FIXUPS.get(f"{name}/{inner}", ()):
                        if body.count(old) != 1:
                            sys.exit(f"{name}/{inner}: fixup no longer matches: {old[:80]!r}")
                        body = body.replace(old, new)
                        unapplied.discard((f"{name}/{inner}", old))
                    if inner == "SKILL.md":
                        header += amble_note(text[body_start:], f"{top}/{rel}")
                    data = (header + body).encode("utf-8")
                with open(target, "wb") as handle:
                    handle.write(data)
        description = scalar(frontmatter, "description")
        index.append(
            {
                "name": name,
                "description": (description if rewritten else adapt_prose(description))[:240],
                "group": group,
                "category": rel.split("/")[0],
                "license": scalar(frontmatter, "license"),
                "hasScripts": has_scripts,
            }
        )

    if unapplied:
        sys.exit(f"fixups for files that were not imported: {sorted(unapplied)}")

    index.sort(key=lambda row: row["name"])
    with open(os.path.join(output, "index.json"), "w", encoding="utf-8", newline="\n") as handle:
        json.dump({"source": "NousResearch/hermes-agent", "commit": commit, "skills": index},
                  handle, indent=2, ensure_ascii=False)
        handle.write("\n")

    with open(os.path.join(source, "LICENSE"), encoding="utf-8") as handle:
        licence = handle.read().replace("\r\n", "\n")
    with open(os.path.join(output, "LICENSE"), "w", encoding="utf-8", newline="\n") as handle:
        handle.write(licence)

    notice = [
        "# Skill library notices",
        "",
        f"These skills come from [NousResearch/hermes-agent](https://github.com/NousResearch/hermes-agent) "
        f"at commit `{commit}`, MIT, Copyright (c) 2025 Nous Research. The text of that licence is in "
        "`LICENSE`. A skill that carried its own licence file upstream keeps it in its folder.",
        "",
        "Amble modified them: frontmatter trimmed, a \"Running in Amble\" note added, product names and "
        "data paths changed, upstream test suites left out. `../scripts/skill-library/import_hermes.py` "
        "performs every change.",
        "",
        f"Upstream has {len(found)} skills ({counts['built-in']} built-in, {counts['optional']} optional). "
        f"{len(index)} are included.",
        "",
        "## Not included",
        "",
    ]
    notice += [f"- `{path}`: {reason}" for path, reason in EXCLUDED.items()]
    notice += ["", "## Rewritten for Amble", ""]
    notice += [f"- `{path}` is shipped as `{name}`, with new text." for path, name in REWRITTEN.items()]
    notice += ["", "## Included without some files", ""]
    notice += [f"- `{name}`: {reason}" for name, (_, reason) in DROPPED_FILES.items()]
    notice += ["", "## Authors and licences, as each skill declares them", ""]
    notice += ["| Skill | Author | Licence |", "| --- | --- | --- |"]
    for row in index:
        author = scalar(meta[row["name"]], "author").replace("|", "\\|") or "Nous Research"
        notice.append(f"| `{row['name']}` | {author} | {row['license']} |")
    with open(os.path.join(output, "NOTICE.md"), "w", encoding="utf-8", newline="\n") as handle:
        handle.write("\n".join(notice) + "\n")
    print(f"included {len(index)}, excluded {len(EXCLUDED)}")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(os.path.abspath(sys.argv[1]), sys.argv[2], os.path.abspath(sys.argv[3]))
