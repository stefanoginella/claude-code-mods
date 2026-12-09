import { expect, test, type Engine } from 'claude-code/testing'

const MSG = { plugin: 'markdown-ink', surface: 'terminal', component: 'AssistantMessage' } as const

const SAMPLE = [
  '# Title',
  '',
  'Some **bold**, *italic*, ***both***, `code`, snake_case_name and a [link](https://example.com).',
  '',
  '## Steps',
  '- first **item**',
  '  - nested _one_',
  '1. numbered',
  '',
  '> quoted *text*',
  '',
  '```ts',
  'const x = 1',
  '```',
  '',
  '| a | b |',
  '|---|---|',
  '| 1 | 2 |',
].join('\n')

test('colors headings, bold and italic; hands code and tables to Markdown', async $ => {
  const ui = await $.ui.mount({ ...MSG, props: { text: SAMPLE, isFirstOfReply: true } })
  const texts = await ui.findAll({ type: 'Text' })
  const by = (t: string) => texts.find(x => x.text === t && x.props.color !== undefined)

  expect(by('Title')?.props).toMatchObject({ color: '#bd93f9', bold: true, underline: true })
  expect(by('Steps')?.props).toMatchObject({ color: '#bd93f9', bold: true })
  expect(by('bold')?.props).toMatchObject({ color: '#ffb86c', bold: true })
  expect(by('italic')?.props).toMatchObject({ color: '#ffb86c', italic: true })
  expect(by('both')?.props).toMatchObject({ color: '#ffb86c', bold: true, italic: true })
  expect(by('code')?.props).toMatchObject({ color: '#50fa7b' })
  expect(texts.some(x => x.text?.includes('snake_case_name'))).toBe(true)
  expect(await ui.find({ type: 'Link' })).toBeDefined()

  const md = await ui.findAll({ type: 'Markdown' })
  expect(md).toHaveLength(2)
  await ui.unmount()
})

test('plain text is left to Claude Code', async $ => {
  const ui = await $.ui.mount({ ...MSG, props: { text: 'Just words.', isFirstOfReply: false } })
  expect(await ui.find({ type: 'Markdown' })).toBeUndefined()
  await ui.unmount()
})

test("keeps the reply row's frame: a blank line above, the bullet in a gutter", async $ => {
  const frame = async (isFirstOfReply: boolean) => {
    const ui = await $.ui.mount({ ...MSG, props: { text: 'Some **bold** words.', isFirstOfReply } })
    const boxes = await ui.findAll({ type: 'Box' })
    const texts = await ui.findAll({ type: 'Text' })
    await ui.unmount()
    return {
      row: boxes[0]?.props,
      gutter: boxes[1]?.props,
      hasBullet: texts.some(x => x.text === '●'),
    }
  }

  const first = await frame(true)
  expect(first.row).toMatchObject({ flexDirection: 'row', marginTop: 1 })
  expect(first.gutter).toMatchObject({ minWidth: 2, flexShrink: 0 })
  expect(first.hasBullet).toBe(true)

  // A later block of the same reply keeps the gutter and leaves it blank.
  const later = await frame(false)
  expect(later.gutter).toMatchObject({ minWidth: 2, flexShrink: 0 })
  expect(later.hasBullet).toBe(false)
})

const DUSK = 'custom:dracula-dusk:dracula-dusk'
const CORE = { plugin: 'engine', tier: 'core' } as const
const LINE = 'Run `git pull`, see [docs](https://example.com).'

const colorsOf = async ($: Engine) => {
  const ui = await $.ui.mount({ ...MSG, props: { text: LINE, isFirstOfReply: true } })
  const texts = await ui.findAll({ type: 'Text' })
  const code = texts.find(x => x.text === 'git pull')?.props
  const link = texts.find(x => x.text === 'docs')?.props
  await ui.unmount()
  return { code: code?.color, link: link?.color, linkUnderline: link?.underline }
}

test('follows the active theme: Dracula Dusk draws code blue and links purple', async ($, on) => {
  // Each hook here stands for the engine.
  let theme = DUSK
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({
    value: [{ key: 'theme', label: 'Theme', kind: 'choice', value: theme, provider: CORE, isLocked: false }],
  }))
  on('config.set', (_, e) => ({ value: e.value }))
  on('prompt.submit', (_, e) => ({ text: e.text }))

  // Read at session start.
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await colorsOf($)).toEqual({ code: '#62a6ff', link: '#bd93f9', linkUnderline: true })

  // Picked in /config.
  await $.config.set({ key: 'theme', value: 'dark', previous: DUSK, provider: CORE, origin: { kind: 'composer' } })
  expect(await colorsOf($)).toEqual({ code: '#50fa7b', link: '#8be9fd', linkUnderline: true })

  // Changed some other way, caught before the next prompt.
  theme = DUSK
  await $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })
  expect((await colorsOf($)).code).toBe('#62a6ff')
})
