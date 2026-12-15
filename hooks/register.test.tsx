import { expect, mock, test } from 'claude-code/testing'

const STRIP = {
  plugin: 'skill-pills',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: true, maxRows: 4, bodyColumns: 120, scroll: { offset: 0, bodyRows: 4 }, view: {} },
} as const

const PANE = {
  plugin: 'skill-pills',
  component: 'Pane',
  requestId: 'skill-pills-history',
  props: { title: 'Skills used today', isFocused: false, bodyColumns: 60, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

test('three channels, one pill per skill per turn, forked kept, history listed', async ($, on) => {
  mock.clock(on, { now: Date.now() })
  mock.store(on)
  const logs: string[] = []
  const toasts: string[] = []
  on('ui.log', (_, e) => { logs.push(JSON.stringify(e)); return { value: undefined } as never })
  on('ui.toast', (_, e) => { toasts.push((e as { message?: string }).message ?? JSON.stringify(e)); return { value: undefined } as never })
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>other strip</Text>
  })
  on('command.register', () => ({ value: { command: 'skills-today' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('skill.prompt', (_, e) => ({ text: e.text }) as never)
  on('tool.call', (_, e) =>
    e.tool === 'Skill' ? ({ result: { success: true, commandName: 'anti-vague', status: 'forked', agentId: 'a1', result: 'ok' } } as never) : ({ result: {} } as never),
  )

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: 'check this' } as never)

  // Channel 1 and 2 name the same skill: one pill, marked forked.
  await $.skill.prompt({ skill: 'project-zero:anti-vague', text: 'x' } as never)
  await $.tool.call({ tool: 'Skill', skill: 'anti-vague' } as never)
  // Channel 3: a Windows-path Read of a canon SKILL.md.
  await $.tool.call({ tool: 'Read', file_path: 'C:\\Users\\x\\.claude\\skills\\taste_canon\\SKILL.md' } as never)
  // An unknown skill tidies its name.
  await $.skill.prompt({ skill: 'foo-bar', text: 'x' } as never)

  const strip = await $.ui.mount({ ...STRIP, surface: 'desktop' })
  const texts = (await strip.findAll({ type: 'Text' })).map(t => t.text).join(' | ')
  expect(texts).toContain('Anti-vague check')
  expect(texts).toContain('(forked)')
  expect(texts).toContain('Your taste')
  expect(texts).toContain('Foo Bar')
  expect(texts).toContain('other strip')
  expect(await strip.findAll({ type: 'Text', text: /^Anti-vague check$/ })).toHaveLength(1)
  expect(toasts.filter(t => t.includes('Anti-vague check'))).toHaveLength(1)
  await strip.unmount()

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(logs).toEqual([])
  expect((await pane.find({ type: 'Text', text: /skills used today/ }))?.text).toBe('3 skills used today')
  await pane.unmount()

  // A new prompt keeps session skills visible until dismissed; a 5th skill triggers +1 overflow.
  await $.prompt.submit({ text: 'next' } as never)
  const nextTurn = await $.ui.mount({ ...STRIP, surface: 'desktop' })
  expect(await nextTurn.find({ type: 'Text', text: /Anti-vague/ })).not.toBe(undefined)
  await nextTurn.press({ key: 'dismiss' } as never)
  await nextTurn.unmount()

  const dismissed = await $.ui.mount({ ...STRIP, surface: 'desktop' })
  expect(await dismissed.find({ type: 'Text', text: /Anti-vague/ })).toBe(undefined)
  expect((await dismissed.find({ type: 'Text', text: /other strip/ }))?.text).toBe('other strip')
  await dismissed.unmount()

  // New skills on a subsequent turn un-dismiss the strip and overflow past 4 shows +1.
  await $.skill.prompt({ skill: 'look-at-it', text: 'x' } as never)
  await $.skill.prompt({ skill: 'color-expert', text: 'x' } as never)
  const overflow = await $.ui.mount({ ...STRIP, surface: 'desktop' })
  const overflowTexts = (await overflow.findAll({ type: 'Text' })).map(t => t.text).join(' | ')
  expect(overflowTexts).toContain('Color expert')
  expect(overflowTexts).toContain('+1')
  await overflow.unmount()
})

const row = (tool: string, input: unknown, output?: unknown) =>
  ({
    plugin: 'skill-pills',
    component: 'ToolUse',
    requestId: 't1',
    props: { tool_use_id: 't1', tool, input, output, isRunning: false, isErrored: false, isInterrupted: false },
  }) as never

test('inline pill: Skill and SKILL.md rows become one pill, others pass through', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>raw row</Text>
  })
  for (const surface of ['terminal', 'desktop'] as const) {
    const skill = await $.ui.mount({ ...(row('Skill', { skill: 'eng-security-audit' }, { status: 'forked' }) as object), surface } as never)
    expect((await skill.find({ type: 'Text', text: /^Security audit$/ }))?.text).toBe('Security audit')
    expect(await skill.find({ type: 'Text', text: /forked/ })).not.toBe(undefined)
    expect(await skill.find({ type: 'Text', text: /raw row/ })).toBe(undefined)
    await skill.unmount()

    const md = await $.ui.mount({ ...(row('Read', { file_path: 'C:/x/.claude/skills/studio-brand-contract-guard/SKILL.md' }) as object), surface } as never)
    expect((await md.find({ type: 'Text', text: /^Brand guard$/ }))?.text).toBe('Brand guard')
    await md.unmount()

    const other = await $.ui.mount({ ...(row('Read', { file_path: 'C:/x/notes.md' }) as object), surface } as never)
    expect((await other.find({ type: 'Text', text: /raw row/ }))?.text).toBe('raw row')
    await other.unmount()
  }
})
