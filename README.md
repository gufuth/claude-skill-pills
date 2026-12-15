# skill-pills

A zero-LLM, deterministic indicator of skill loads for the Claude desktop app. It replaces skill-pulse (toasts plus a Haiku receipt) with three quiet surfaces:

1. **Inline pill.** A `Skill` tool row, or a `Read` of `.../skills/<name>/SKILL.md`, draws as one line: colored dot, plain label, dim slug, and `forked` when the skill ran in a sub-agent. Ctrl+O (expanded view) and errored rows keep the raw row.
2. **Live strip above the prompt.** This turn's skills as colored chips, updated as each fires, with a `History` button and a `×` dismiss. Hidden when nothing fired this turn or a survey is showing.
3. **History pane.** `/skills-today` (or the `History` button) opens "Skills used today", newest first: `HH:MM  ● Label  (slug)`.

Captured channels: `skill.prompt` (slash commands, prompt-expanded skills), the `Skill` tool (with its inline/forked status), and `Read` of a `SKILL.md`. Each skill counts once per turn. History is kept in the mod's own user store, capped at 500 entries, never in a repo.

No model calls, no registered tools, no toasts by default (set `TOAST = true` in `hooks/register.tsx` for one).

Installed from the local marketplace in this folder:

    claude plugin marketplace add "~/.claude/mods/skill-pills"
    claude plugin install skill-pills@skill-pills-local --scope user

Turn it off with `claude plugin disable skill-pills@skill-pills-local`.
