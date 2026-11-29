import { expect, test } from 'claude-code/testing'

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
