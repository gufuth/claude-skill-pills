import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Pill } from '../types'

// Skill Pills: a zero-LLM, deterministic indicator of skill loads.
//  - inline: a Skill tool row (or a Read of .../skills/<name>/SKILL.md) draws as one compact pill
//  - live strip above the prompt with this turn's skills, a History button and a dismiss
//  - /skills-today (and the History button): a pane of today's fires
// Three capture channels: skill.prompt, the Skill tool, and Reads of SKILL.md.
// No model calls, no registered tools. History lives in the mod's user store
// (never a repo), capped at 500 entries.

/** Flip to false to silence the one-time-per-session skill toast. */
const TOAST = true

const PANE = 'skill-pills-history'
const PANE_TITLE = 'Skills used today'
const HISTORY_KEY = 'history'
const HISTORY_CAP = 500
const MAX_CHIPS = 4

const turn = atom({ plugin: 'skill-pills', key: 'turn' } as const, [], { shape: 'pill-1' })
const session = atom({ plugin: 'skill-pills', key: 'session' } as const, [], { shape: 'pill-1' })
const isDismissed = atom({ plugin: 'skill-pills', key: 'isDismissed' } as const, false)
const rev = atom({ plugin: 'skill-pills', key: 'rev' } as const, 0)
const toasted = new Set<string>()

const C = {
  writing: '#a78bfa',
  check: '#34d399',
  research: '#60a5fa',
  visual: '#fb923c',
  media: '#f472b6',
  plan: '#facc15',
  system: '#94a3b8',
}

const FALLBACK_COLORS = ['#e07a52', '#a78bfa', '#34d399', '#60a5fa', '#f472b6', '#f5b942']

function pickColor(key: string): string {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return FALLBACK_COLORS[h % FALLBACK_COLORS.length]!
}

function hexToRgba(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return `rgba(148, 163, 184, ${alpha})`
  const n = parseInt(m[1]!, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

// Plain name + what it is for. Reused from skill-pulse, plus the seven global eng-/studio- skills.
const PLAIN: Record<string, [string, string, string]> = {
  'anti-vague': ['Anti-vague check', 'finds lines that say nothing', C.check],
  'pz-writing': ['Writing mode', 'drafts and tightens copy in your voice', C.writing],
  'the-proving': ['The Proving', 'tests if the work is good enough to ship', C.check],
  'look-at-it': ['Look at it', 'renders the page and actually looks', C.visual],
  'plain-english': ['Plain English', 'says it short and simple', C.writing],
  'adhd-doc': ['Glanceable doc', 'turns dense info into cards', C.writing],
  'crew-recap': ['Crew recap', 'what the helpers did, in plain words', C.system],
  'measure-before-you-claim': ['Measure first', 'checks the number before claiming', C.check],
  'say-it-out-loud': ['Say it out loud', 'reads copy aloud for stumbles', C.writing],
  'mid-bucket-mode': ['Mid-bucket mode', 'keeps judgment, farms out legwork', C.system],
  'fire-away': ['Fire away', 'runs a long job end to end', C.system],
  'pz-media': ['Media mode', 'images, video and visual prompts', C.media],
  'source-distillation': ['Source distillation', 'boils sources down to what matters', C.research],
  'brief-to-plan': ['Brief to plan', 'turns a brief into a phased plan', C.plan],
  'not-dumb-check': ['Not-dumb check', 'last look for anything wrong or odd', C.check],
  'the-tape': ['The Tape', 'checks copy against a named playbook', C.check],
  'the-advisory-board': ['Advisory board', 'different smart takes on a call', C.plan],
  council_canon: ['The council', 'a jury of models settles a hard call', C.plan],
  'deja-vu': ['Deja vu', 'checks if this already exists first', C.research],
  'canon-doctor': ['Canon doctor', 'finds dead rules and references', C.system],
  'routine-spotter': ['Routine spotter', 'finds chores you keep doing by hand', C.system],
  'skills-home': ['Skills home', 'shows every skill you have', C.system],
  'video-read': ['Video read', 'pulls what a video says and shows', C.research],
  'media-helpers': ['Media helpers', 'fixes light, sound, size of media', C.media],
  'ffmpeg-skill': ['Video editor', 'cuts, joins and captions video', C.media],
  hyperframes: ['HyperFrames', 'builds motion graphics', C.media],
  'beat-scan': ['Beat scan', 'what happened on your beats this week', C.research],
  'idea-grid': ['Idea grid', 'post ideas from your beats', C.writing],
  'to-questionnaire': ['Questionnaire', 'turns a blocker into questions to send', C.plan],
  'research-brief': ['Research brief', 'a sourced brief on a question', C.research],
  'show-me': ['Show me', 'draws it instead of describing it', C.visual],
  'humanize-ui': ['Humanize UI', 'makes a screen feel less generic', C.visual],
  auteur: ['Auteur', 'art-directs a new website', C.visual],
  'art-studio': ['Art studio', 'makes original art', C.visual],
  'color-expert': ['Color expert', 'palettes and contrast', C.visual],
  image_routing_canon: ['Image routing', 'picks the right image model', C.media],
  restoration_routing_canon: ['Restoration', 'cleans up existing media', C.media],
  taste_canon: ['Your taste', 'loads your creative DNA', C.writing],
  writing_dna_canon: ['Writing floor', 'loads your writing rules', C.writing],
  visual_canon: ['Chart rules', 'chart and contrast rules', C.visual],
  visual_direction_canon: ['Layout rules', 'deck and layout judgment', C.visual],
  surface_design_canon: ['Design defaults', 'first-draft design reflexes', C.visual],
  wave_runner_canon: ['Wave runner', 'works a long list in batches', C.system],
  status_heartbeat_canon: ['Heartbeat', 'keeps a status you can glance at', C.system],
  'session-continuity': ['Save / resume', 'saves your place for a fresh chat', C.system],
  north_star: ['North star', 'checks work against the goal', C.plan],
  'north-star': ['North star', 'checks work against the goal', C.plan],
  'split-brain': ['Split brain', 'two takes argue it out', C.plan],
  'wait-what': ['Wait, what', 'says it again more plainly', C.writing],
  'write-deliberately': ['Write deliberately', 'slow, careful drafting', C.writing],
  prototype: ['Prototype', 'a quick working mock', C.visual],
  recipes: ['Recipes', 'saves or reruns a job that worked', C.system],
  'book-this': ['Book this', 'turns a book into a skill', C.research],
  // The seven global eng-/studio- skills (added 2026-12-08).
  'eng-compute-orchestrator': ['Compute orchestrator', 'picks model and effort for the job', C.system],
  'eng-security-audit': ['Security audit', 'checks code for security holes', C.check],
  'eng-self-evolving-hygiene': ['Self hygiene', 'keeps rules and skills tidy', C.system],
  'studio-creative-direction': ['Creative direction', 'picks the craft tier and builds it', C.visual],
  'studio-multimodal-pipeline': ['Media pipeline', 'chains image, video and audio steps', C.media],
  'studio-visual-rubric-qa': ['Visual QA', 'scores visuals against the rubric', C.check],
  'studio-brand-contract-guard': ['Brand guard', 'keeps locked brand words intact', C.check],
}

const SCOPED = /^[\w-]+:/
const SKILL_MD = /\/skills\/([^/]+)\/SKILL\.md$/i

export function keyOf(skill: string): string {
  return skill.replace(SCOPED, '')
}

export function plain(skill: string): { label: string; does: string; color: string } {
  const key = keyOf(skill)
  const hit = PLAIN[skill] ?? PLAIN[key]
  if (hit) return { label: hit[0], does: hit[1], color: hit[2] }
  const label = key
    .replace(/_canon$/, '')
    .replace(/[-_]+/g, ' ')
    .trim()
    .replace(/\b\w/g, c => c.toUpperCase())
  return { label: label || key, does: '', color: pickColor(key) }
}

/** The skill a Read path loads, or undefined. Accepts Windows backslashes. */
export function skillFromPath(path: unknown): string | undefined {
  if (typeof path !== 'string') return undefined
  const m = path.replace(/\\/g, '/').match(SKILL_MD)
  return m?.[1]
}

function hhmm(at: number): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// Store writes go one at a time within this session, and each is a compare-and-set
// (ifVersion), so two sessions writing at once retry instead of overwriting each other.
let storeChain: Promise<unknown> = Promise.resolve()
const CAS_TRIES = 5

// Engines before 2.1.335 have no versioned store (one-arg get, void set). The options go in as a
// spread typed `[]`, so the calls check against either engine's types; an engine without versions
// ignores them and the code falls back to a plain write.
async function appendHistory($: EngineInterface, pill: Pill): Promise<void> {
  for (let i = 0; i < CAS_TRIES; i++) {
    const held = (await $.store.get(HISTORY_KEY, ...([{ isVersioned: true }] as unknown as []))) as unknown as
      | { value?: unknown; version?: unknown }
      | undefined
    if (!held || Array.isArray(held) || typeof held.version !== 'number') {
      // A store without versions: plain write (this session's chain still serializes).
      const plainLog: unknown = await $.store.get(HISTORY_KEY)
      await $.store.set(HISTORY_KEY, [...(Array.isArray(plainLog) ? (plainLog as Pill[]) : []), pill].slice(-HISTORY_CAP))
      return
    }
    const log = Array.isArray(held.value) ? (held.value as Pill[]) : []
    const answer = (await $.store.set(
      HISTORY_KEY,
      [...log, pill].slice(-HISTORY_CAP),
      ...([{ ifVersion: held.version }] as unknown as []),
    )) as unknown as { isSet?: boolean } | undefined
    if (answer?.isSet !== false) return // false only on a version clash: read again and retry
  }
  throw new Error(`history write lost the race ${CAS_TRIES} times`)
}

async function record($: EngineInterface, skill: string, via: Pill['via'], forked = false): Promise<void> {
  const key = keyOf(skill)
  if (!key) return
  const p = plain(skill)
  const pill: Pill = { skill, key, label: p.label, color: p.color, at: await $.clock.now(), via }
  if (forked) pill.forked = true
  let isNew = false
  await update($, turn, list => {
    const i = list.findIndex(f => f.key === key)
    if (i === -1) {
      isNew = true
      return [...list, pill]
    }
    return forked ? list.map((f, j) => (j === i ? { ...f, forked: true } : f)) : list
  })
  await update($, session, list => {
    const prev = list.find(f => f.key === key)
    const merged: Pill = prev?.forked && !pill.forked ? { ...pill, forked: true } : pill
    return [merged, ...list.filter(f => f.key !== key)]
  })
  if (!isNew) return
  await update($, isDismissed, () => false)
  // Not awaited: the tool's result never waits on history I/O. A failed write is logged, never thrown.
  storeChain = storeChain
    .then(async () => {
      await appendHistory($, pill)
      await update($, rev, n => n + 1)
    })
    .catch(error => $.ui.log(`skill-pills: history not saved for ${key}: ${String(error)}`, { to: 'debug' }))
  if (TOAST && !toasted.has(key)) {
    toasted.add(key)
    $.ui.toast(`● ${p.label}${p.does ? ' — ' + p.does : ''}`)
  }
}

async function openHistory($: EngineInterface): Promise<void> {
  await $.ui.open({ id: PANE, title: PANE_TITLE })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    toasted.clear()
    try {
      await $.command.register({ name: 'skills-today', description: 'Show the skills used today' })
    } catch (error) {
      $.ui.log(`skill-pills: /skills-today not registered: ${String(error)}`, { to: 'debug' })
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    await update($, turn, () => [])
    return next(e)
  }).catch(($, e, next) => next(e))

  // Channel 1: slash commands and prompt-expanded skills.
  on('skill.prompt', async ($, e, next) => {
    try {
      await record($, e.skill, 'prompt')
    } catch {
      // display only; never get in the skill's way
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // Channel 2: the Skill tool. Recorded once the call answers, so the forked/inline status is known.
  on('tool.call', { tool: 'Skill' }, async ($, e, next) => {
    const ran = await next(e)
    try {
      if (ran.deny === undefined && ran.isError !== true) {
        const result = ran.result as { status?: string } | undefined
        await record($, e.skill, 'skill', result?.status === 'forked')
      }
    } catch {
      // display only
    }
    return ran
  }).catch(($, e, next) => next(e))

  // Channel 3: Reads of .../skills/<name>/SKILL.md (canon skills loaded by Read).
  on('tool.call', { tool: 'Read' }, async ($, e, next) => {
    const ran = await next(e)
    try {
      const skill = skillFromPath(e.file_path)
      if (skill && ran.deny === undefined && ran.isError !== true) {
        await record($, skill, 'read')
      }
    } catch {
      // display only
    }
    return ran
  }).catch(($, e, next) => next(e))

  // Surface 1: the inline timeline pill in place of the raw Skill / SKILL.md Read row.
  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const props = e.props
    if (props.isExpanded === true || props.isErrored || props.isInterrupted) return next(e)
    const input = (props.input ?? {}) as { skill?: unknown; file_path?: unknown }
    let skill: string | undefined
    let forked = false
    if (props.tool === 'Skill') {
      skill = typeof input.skill === 'string' ? input.skill : undefined
      forked = (props.output as { status?: string } | undefined)?.status === 'forked'
    } else if (props.tool === 'Read') {
      skill = skillFromPath(input.file_path)
    }
    if (!skill) return next(e)
    const p = plain(skill)
    const { Box, Text } = $.ui.resolve(e)
    if (e.surface === 'desktop') {
      return (
        <Box
          flexDirection="row"
          alignItems="center"
          paddingX={1}
          paddingY={0}
          borderStyle="single"
          borderColor={hexToRgba(p.color, 0.45)}
          backgroundColor={hexToRgba(p.color, 0.16)}
        >
          <Text color={p.color}>● </Text>
          <Text bold>{p.label}</Text>
          <Text dimColor> {keyOf(skill)}</Text>
          {forked ? <Text dimColor> · forked</Text> : null}
          {props.isRunning ? <Text dimColor> · loading</Text> : null}
        </Box>
      )
    }
    return (
      <Box>
        <Text color={p.color}>● </Text>
        <Text bold>{p.label}</Text>
        <Text dimColor> {keyOf(skill)}</Text>
        {forked ? <Text dimColor> · forked</Text> : null}
        {props.isRunning ? <Text dimColor> · loading</Text> : null}
      </Box>
    )
  })

  // Surface 2: the live strip above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const below = await next(e)
    if (e.props.hasSurvey || (await read($, isDismissed))) return below
    const cur = await read($, turn)
    const all = await read($, session)
    if (all.length === 0) return below
    const currentKeys = new Set(cur.map(p => p.key))
    const shown = all.slice(0, MAX_CHIPS)
    const extra = all.length - shown.length
    const { Box, Text, Button } = $.ui.resolve(e)
    const strip =
      e.surface === 'desktop' ? (
        <Box
          key="skill-pills-bar"
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          gap={1}
          paddingX={1}
          paddingY={0}
        >
          <Box flexDirection="row" alignItems="center" flexWrap="wrap" gap={1} flexShrink={1} minWidth={0}>
            <Text dimColor>Skills</Text>
            {shown.map(f => {
              const active = currentKeys.has(f.key)
              const color = !f.color || f.color === C.system ? pickColor(f.key) : f.color
              return (
                <Box
                  key={f.key}
                  flexDirection="row"
                  alignItems="center"
                  paddingX={1}
                  paddingY={0}
                  borderStyle="single"
                  borderColor={hexToRgba(color, active ? 0.65 : 0.38)}
                  backgroundColor={hexToRgba(color, active ? 0.24 : 0.14)}
                >
                  <Text color={color}>● </Text>
                  <Text bold={active || undefined} dimColor={!active || undefined}>{f.label}</Text>
                  {f.forked ? <Text dimColor> (forked)</Text> : null}
                </Box>
              )
            })}
            {extra > 0 ? <Text dimColor>+{extra}</Text> : null}
          </Box>
          <Box flexDirection="row" alignItems="center" gap={1} flexShrink={0}>
            <Button plain key="history" label="History" onPress={() => openHistory($)} />
            <Button plain key="dismiss" label="×" onPress={() => update($, isDismissed, () => true)} />
          </Box>
        </Box>
      ) : (
        <Box key="skill-pills-bar" flexDirection="row" gap={1}>
          <Text dimColor>Skills </Text>
          {shown.map((f, i) => {
            const active = currentKeys.has(f.key)
            return (
              <Text key={f.key}>
                {i > 0 ? '  ' : ''}
                <Text color={f.color}>● </Text>
                <Text bold={active || undefined} dimColor={!active || undefined}>{f.label}</Text>
                {f.forked ? <Text dimColor> (forked)</Text> : null}
              </Text>
            )
          })}
          {extra > 0 ? <Text dimColor>+{extra}</Text> : null}
          <Button key="history" label="History" onPress={() => openHistory($)} />
          <Button key="dismiss" label="×" onPress={() => update($, isDismissed, () => true)} />
        </Box>
      )
    return below ? (
      <Box key="skill-pills-stack" flexDirection="column">
        {strip}
        {below}
      </Box>
    ) : (
      strip
    )
  })

  // Surface 3: the history pane.
  on('command.run', { command: 'skills-today' }, async $ => {
    await openHistory($)
    return { text: 'Opened today’s skill history.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    await read($, rev) // redraw when history grows
    const { Box, Text } = $.ui.resolve(e)
    const log = ((await $.store.get(HISTORY_KEY)) as Pill[] | undefined) ?? []
    const day = new Date(await $.clock.now()).toDateString()
    const today = log.filter(f => new Date(f.at).toDateString() === day).reverse()
    return (
      <Box flexDirection="column">
        <Text bold>{today.length === 0 ? 'No skills used yet today.' : `${today.length} skills used today`}</Text>
        {today.map(f => {
          const color = !f.color || f.color === C.system ? pickColor(f.key) : f.color
          return (
            <Text key={`${f.key}-${f.at}`}>
              <Text dimColor>{hhmm(f.at)}  </Text>
              <Text color={color}>● </Text>
              <Text bold>{f.label}</Text>
              <Text dimColor>  ({f.key})</Text>
            </Text>
          )
        })}
      </Box>
    )
  })
}
