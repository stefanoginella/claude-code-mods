import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'
import { parse } from '../hooks/register'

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

  expect(by('Title')?.props).toMatchObject({ color: 'claude', bold: true, underline: true })
  expect(by('Steps')?.props).toMatchObject({ color: 'claude', bold: true })
  expect(by('bold')?.props).toMatchObject({ color: 'warning', bold: true })
  expect(by('italic')?.props).toMatchObject({ color: 'warning', italic: true })
  expect(by('both')?.props).toMatchObject({ color: 'warning', bold: true, italic: true })
  expect(by('code')?.props).toMatchObject({ color: 'success' })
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

test('a summary row is left to Claude Code, which marks it', async $ => {
  const ui = await $.ui.mount({ ...MSG, props: { text: 'Read **two** files.', isFirstOfReply: true, isSummary: true } })
  expect(await ui.keepsBeneath()).toBe(true)
  await ui.unmount()
})

// A drawn element as plain data, and a walk over its descendants.
type Node = { type: string; props?: Record<string, unknown>; children?: unknown[] }
const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && 'type' in x
const nodes = (n: Node): Node[] => [n, ...(n.children ?? []).filter(isNode).flatMap(nodes)]
const shows = (n: Node, s: string) => nodes(n).some(c => c.children?.includes(s) || c.props?.text === s)
const PINK = 'remember' // list markers' theme key

// The reply's block column, and the list rows (marker + body) in it.
const layout = async ($: Engine, text: string) => {
  const ui = await $.ui.mount({ ...MSG, props: { text, isFirstOfReply: true } })
  const boxes = (await ui.findAll({ type: 'Box' })) as Node[]
  const texts = await ui.findAll({ type: 'Text' })
  const md = await ui.findAll({ type: 'Markdown' })
  await ui.unmount()
  const rows = boxes.filter(b => b.props?.flexDirection === 'row' && isNode(b.children?.[0]) && b.children[0].props?.color === PINK)
  return {
    blocks: (boxes[2]!.children ?? []).filter(isNode),
    markers: texts.filter(t => t.props.color === PINK && t.text.trim()).map(t => t.text),
    md: md.map(m => m.props.text),
    rowOf: (s: string) => rows.filter(r => shows(r, s)).at(-1),
    texts,
  }
}

test('a fence in a list item stays in the item, its code never parsed', async $ => {
  // Four spaces under a bullet: was merged into the item, `- foo` a new item.
  const deep = await layout($, ['- Run:', '    ```sh', '    - foo', '    ```', '- Done'].join('\n'))
  expect(deep.md).toEqual(['```sh\n- foo\n```'])
  expect(deep.markers).toEqual(['• ', '• '])
  expect(deep.blocks).toHaveLength(1)
  expect(deep.rowOf('Run:')).toBeDefined()
  expect(deep.rowOf('```sh\n- foo\n```')).toBe(deep.rowOf('Run:'))

  // Three spaces under a number: was a top-level fence that split the list.
  const num = await layout($, ['1. Install:', '   ```sh', '   npm i', '   ```', '2. Run'].join('\n'))
  expect(num.md).toEqual(['```sh\nnpm i\n```'])
  expect(num.markers).toEqual(['1. ', '2. '])
  expect(num.blocks).toHaveLength(1)
  expect(num.rowOf('Install:')).toBeDefined()
  expect(num.rowOf('```sh\nnpm i\n```')).toBe(num.rowOf('Install:'))

  // A fence under a parent item, after a nested one, sits at the parent's indent.
  const up = await layout($, ['1. Install:', '   - first', '   ```sh', '   npm i', '   ```', '2. Run'].join('\n'))
  expect(up.markers).toEqual(['1. ', '• ', '2. '])
  expect(up.rowOf('```sh\nnpm i\n```')?.props?.paddingLeft).toBe(0)
})

test('an indented paragraph after a blank line stays in its list item', async $ => {
  const out = await layout($, ['- first', '', '  more *text*', '- second'].join('\n'))
  expect(out.blocks).toHaveLength(1)
  expect(out.markers).toEqual(['• ', '• '])
  expect(out.rowOf('first')).toBeDefined()
  expect(out.rowOf('more ')).toBe(out.rowOf('first'))
})

test('a quote holds blocks: lists, nested quotes, fences', async $ => {
  const QUOTE = 'inactive'
  const out = await layout($, ['> - an item', '> > nested', '>', '> ```js', '> x', '> ```'].join('\n'))
  expect(out.markers).toEqual(['• '])
  const styled = (s: string) => out.texts.find(t => t.text === s && t.props.color !== undefined)?.props
  expect(styled('an item')).toMatchObject({ color: QUOTE, italic: true })
  expect(styled('nested')).toMatchObject({ color: QUOTE, italic: true })
  expect(out.texts.filter(t => t.text === '▎ ')).toHaveLength(2)
  expect(out.md).toEqual(['```js\nx\n```'])
})

// One of each kind of ink, and the color each one is drawn in.
const SWATCH = ['# Head', '', '**bold** `code` [docs](https://example.com)', '', '- item', '', '> quote', '', '---'].join('\n')

const inkOf = async ($: Engine) => {
  const ui = await $.ui.mount({ ...MSG, props: { text: SWATCH, isFirstOfReply: true } })
  const texts = await ui.findAll({ type: 'Text' })
  await ui.unmount()
  const color = (is: (t: string) => boolean) =>
    texts.find(x => typeof x.text === 'string' && is(x.text) && x.props.color !== undefined)?.props.color
  return {
    headings: color(t => t === 'Head'),
    emphasis: color(t => t === 'bold'),
    code: color(t => t === 'code'),
    links: color(t => t === 'docs'),
    markers: color(t => t === '• '),
    quotes: color(t => t === '▎ '),
    rules: color(t => t.startsWith('─')),
  }
}

const THEME_KEYS = {
  headings: 'claude',
  emphasis: 'warning',
  code: 'success',
  links: 'suggestion',
  markers: 'remember',
  quotes: 'inactive',
  rules: 'promptBorder',
}

const DRACULA = {
  headings: '#bd93f9',
  emphasis: '#ffb86c',
  code: '#50fa7b',
  links: '#8be9fd',
  markers: '#ff79c6',
  quotes: '#9aa5ce',
  rules: '#8b93b8',
}

test('the default palette draws theme keys, so it follows any theme', async $ => {
  expect(await inkOf($)).toEqual(THEME_KEYS)
})

test("the dracula palette draws Dracula's hex values", { options: { palette: 'dracula' } }, async $ => {
  expect(await inkOf($)).toEqual(DRACULA)
})

test(
  'a color set in /config wins over the palette; an empty or bad one leaves it',
  { options: { palette: 'dracula', code: '#123456', links: ' error ', headings: '', quotes: 'not a color!' } },
  async $ => {
    expect(await inkOf($)).toEqual({ ...DRACULA, code: '#123456', links: 'error' })
  },
)

const DUSK = 'custom:dracula-dusk:dracula-dusk'
const CORE = { plugin: 'engine', tier: 'core' } as const

// Stands for the engine: a session whose theme setting is `theme.value`.
const engine = async ($: Engine, on: On, theme: { value: string }) => {
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('config.list', () => ({
    value: [{ key: 'theme', label: 'Theme', kind: 'choice', value: theme.value, provider: CORE, isLocked: false }],
  }))
  on('config.set', (_, e) => {
    if (typeof e.value === 'string') theme.value = e.value
    return { value: e.value }
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
}
const submit = ($: Engine) => $.prompt.submit({ text: 'hi', wait: false, origin: { kind: 'composer' } })
const pick = ($: Engine, value: string, previous: string) =>
  $.config.set({ key: 'theme', value, previous, provider: CORE, origin: { kind: 'composer' } })

test('Dracula Dusk gets blue code and purple links, followed through /config and each prompt', async ($, on) => {
  const theme = { value: DUSK }
  await engine($, on, theme)
  expect(await inkOf($)).toEqual({ ...THEME_KEYS, code: '#62a6ff', links: 'claude' })

  // Picked in /config: the next drawing follows, no prompt in between.
  await pick($, 'dark', DUSK)
  expect(await inkOf($)).toEqual(THEME_KEYS)
  await pick($, DUSK, 'dark')
  expect(await inkOf($)).toEqual({ ...THEME_KEYS, code: '#62a6ff', links: 'claude' })

  // Changed some other way: caught before the next prompt.
  theme.value = 'dark'
  await submit($)
  expect(await inkOf($)).toEqual(THEME_KEYS)

  theme.value = DUSK
  await submit($)
  expect((await inkOf($)).code).toBe('#62a6ff')
})

test('under Dracula Dusk, a /config color still wins', { options: { code: 'ide' } }, async ($, on) => {
  await engine($, on, { value: DUSK })
  expect(await inkOf($)).toEqual({ ...THEME_KEYS, code: 'ide', links: 'claude' })
})

test('the dracula palette ignores the theme', { options: { palette: 'dracula' } }, async ($, on) => {
  await engine($, on, { value: DUSK })
  expect(await inkOf($)).toEqual(DRACULA)
})

test('a parse is kept per text, the oldest dropped past 200', () => {
  const first = parse('# kept *once*')
  expect(parse('# kept *once*')).toBe(first)
  for (let i = 0; i < 200; i++) parse(`# filler ${i}`)
  expect(parse('# kept *once*')).not.toBe(first)
  expect(parse('# kept *once*')).toEqual(first)
})

// What a reply draws: its texts and its links' targets.
const drawn = async ($: Engine, text: string) => {
  const ui = await $.ui.mount({ ...MSG, props: { text, isFirstOfReply: true } })
  const texts = await ui.findAll({ type: 'Text' })
  const links = await ui.findAll({ type: 'Link' })
  await ui.unmount()
  return {
    texts,
    styled: (s: string) => texts.find(t => t.text === s && t.props.color !== undefined)?.props,
    hrefs: links.map(l => l.props.href),
    rules: texts.filter(t => t.text.startsWith('───')).length,
  }
}

test('setext headings: `===` an h1, `---` an h2; `---` after a blank line or a list a rule', async $ => {
  const out = await drawn($, ['Big', '===', '', 'Small', '---', '', 'para', '', '---', '', '- item', '---'].join('\n'))
  expect(out.styled('Big')).toMatchObject({ color: 'claude', bold: true, underline: true })
  expect(out.styled('Small')).toMatchObject({ color: 'claude', bold: true })
  expect(out.styled('Small')?.underline).toBeFalsy()
  expect(out.styled('item')).toBeUndefined() // the item's text, not a heading
  expect(out.rules).toBe(2)
  expect(out.texts.some(t => t.text.includes('==='))).toBe(false)

  // With no other Markdown in the reply, the underline alone is enough.
  expect((await drawn($, 'Alone\n=====')).styled('Alone')).toMatchObject({ color: 'claude', underline: true })
})

test('reference links resolve from definitions anywhere; the definitions leave no line', async $ => {
  const out = await drawn(
    $,
    [
      'See [the docs][d], the [Guide][] and [api].',
      '',
      'Not [this][nope] nor [that].',
      '',
      '[d]: https://d.example',
      "[guide]: <https://g.example> 'The guide'",
      '[API]: https://a.example "API"',
    ].join('\n'),
  )
  expect(out.hrefs).toEqual(['https://d.example', 'https://g.example', 'https://a.example'])
  expect(out.styled('the docs')).toMatchObject({ color: 'suggestion', underline: true })
  expect(out.texts.some(t => t.text.includes('Not [this][nope] nor [that].'))).toBe(true)
  expect(out.texts.some(t => /\]:|The guide|"API"/.test(t.text))).toBe(false)
})

test('bare URLs are links, trailing punctuation left out; code and links untouched', async $ => {
  const out = await drawn(
    $,
    [
      'Go to https://a.example/x. Or (see https://b.example/w/Foo_(bar)), and http://c.example: done.',
      'Not `https://code.example`, nor [https://text.example](https://to.example) or <https://auto.example>.',
    ].join('\n'),
  )
  expect(out.hrefs).toEqual([
    'https://a.example/x',
    'https://b.example/w/Foo_(bar)',
    'http://c.example',
    'https://to.example',
    'https://auto.example',
  ])
  expect(out.styled('https://a.example/x')).toMatchObject({ color: 'suggestion', underline: true })
  expect(out.styled('https://code.example')).toMatchObject({ color: 'success' })
  expect(out.styled('https://text.example')).toMatchObject({ color: 'suggestion' })

  // With no other Markdown in the reply, a URL alone is enough.
  expect((await drawn($, 'See https://plain.example')).hrefs).toEqual(['https://plain.example'])
})

test('struck text takes the muted quote color; emphasis and code still decide inside', async $ => {
  const out = await drawn($, '~~gone~~, ~~**loud**~~ and ~~`kept`~~')
  expect(out.styled('gone')).toMatchObject({ color: 'inactive', strikethrough: true })
  expect(out.styled('loud')).toMatchObject({ color: 'warning', bold: true, strikethrough: true })
  expect(out.styled('kept')).toMatchObject({ color: 'success', strikethrough: true })
})

test('on desktop, vscode and mobile the row is left to Claude Code', async $ => {
  for (const surface of ['desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...MSG, surface, props: { text: SAMPLE, isFirstOfReply: true } })
    expect(await ui.keepsBeneath()).toBe(true)
    const boxes = await ui.findAll({ type: 'Box' })
    expect(boxes.some(b => b.props.marginTop === 1 && b.props.flexDirection === 'row')).toBe(false)
    expect(await ui.find({ type: 'Link' })).toBeUndefined()
    await ui.unmount()
  }
})
