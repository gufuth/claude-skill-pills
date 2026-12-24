# skill-pills

See which skills Claude Code actually used. A small mod for the Claude desktop app that marks every skill load as it happens, with no model calls.

This is an independent project. It is not affiliated with or endorsed by Anthropic.

## Install

Inside Claude Code:

```
/plugin marketplace add gufuth/claude-skill-pills
/plugin install skill-pills@claude-skill-pills
```

Restart Claude Code, then run any skill. Turn it off with `/plugin disable skill-pills@claude-skill-pills`.

## What you see

1. **Inline pill.** A `Skill` tool row, or a `Read` of `.../skills/<name>/SKILL.md`, draws as one line: colored dot, plain label, dim slug, and `forked` when the skill ran in a sub-agent. Ctrl+O (expanded view) and errored rows keep the raw row.
2. **Live strip above the prompt.** This turn's skills as colored chips, updated as each fires, with a `History` button and a `×` dismiss. Hidden when nothing fired this turn or a survey is showing.
3. **History pane.** `/skills-today` (or the `History` button) opens "Skills used today", newest first: `HH:MM  ● Label  (slug)`.
4. **One toast per skill per session**, the first time it loads. Set `TOAST = false` in `hooks/register.tsx` to silence it.

## How it works

It watches three things: `skill.prompt` (slash commands and prompt-expanded skills), the `Skill` tool (with its inline or forked status), and `Read` of a `SKILL.md`. Each skill counts once per turn. History stays on your computer in the mod's own store, capped at 500 entries, never in a repo.

## Test

```
claude plugin test .
```

## License

MIT. See `LICENSE`.
