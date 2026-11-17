---
name: skillspector-security-gate
description: Before installing, enabling or running any third-party skill, plugin, MCP server, npm package with install scripts, or code copied from a repo, scan it with NVIDIA SkillSpector and report the risks first.
---

# SkillSpector security gate

This project requires every third-party skill, plugin, MCP server, GitHub repo or downloaded code package to be checked for malicious behaviour before it is installed, enabled or executed. Use NVIDIA SkillSpector (https://github.com/NVIDIA/SkillSpector, Apache-2.0).

## When to run

Run the gate BEFORE any of these:
- Adding, updating or removing a skill in `.claude/skills/` or a plugin in `.claude/settings.json`.
- Adding or running an MCP server.
- Cloning a repo and running its install scripts or code.
- Adding an npm package that has install scripts, or any package the team has not used before.

Do not run it for ordinary documents, web pages, or code written in this repo.

## How to run

1. Check SkillSpector is installed: `skillspector --version`. If not: `uv tool install git+https://github.com/NVIDIA/skillspector.git` (install `uv` first if missing: https://docs.astral.sh/uv/).
2. Put the target in its own empty folder outside this repo (e.g. `git clone --depth 1 <url> ../scan/<name>`). Do not run any of its scripts.
3. Scan statically (no API key needed):
   `skillspector scan <path-or-github-url> --recursive --no-llm --format json --output skillspector-report.json`
4. Open every HIGH and CRITICAL finding at its file and line. Static rules give many false positives (e.g. security-teaching examples, `subprocess` calls in tooling, `rm` of temp files). Decide for each:
   - Where does network traffic go? Only to the vendor's documented domains?
   - Does it read credentials, `.env`, `~/.ssh`, browser data or agent config and send them anywhere?
   - Does it hide instructions to the agent, obfuscate code (base64/eval), add persistence (cron, shell rc files, hooks) or download and execute remote code?
5. Report to the developer before going further:
   - Verdict: **Safe to use**, **Use with caution** (what to watch), or **Do not install** (the real threats).
   - Real risks and false positives, one line each.
   - Never install or run the target while a real HIGH/CRITICAL risk is unexplained. Ask first.
6. After approval, install project skills with `npx skills add <owner/repo> --skill <name> -a claude-code --copy` so the version is pinned in `skills-lock.json`, and commit both.

## Limits

A clean scan lowers risk but does not prove code is safe; it checks known patterns. Static mode cannot judge intent.
