import type { EngineInterface, PluginOptions, Register, RenderElement } from 'claude-code'

// markdown-ink: colored Markdown in Claude Code's terminal replies.
// A palette gives each kind of ink a color: a theme key, which follows the
// person's theme, or a hex value. The keys match the plugin's /config fields.
type Palette = {
  headings: string
  emphasis: string
  code: string
  links: string
  markers: string
  quotes: string
  rules: string
}

// The default: semantic theme keys, so the ink suits any theme, light ones
// included. Under Dracula Contrast they hold exactly DRACULA's values.
const THEME: Palette = {
  headings: 'claude',
  emphasis: 'warning',
  code: 'success',
  links: 'suggestion',
  markers: 'remember',
  quotes: 'inactive',
  rules: 'promptBorder',
}

// Dracula's own (draculatheme.com), the same on any theme.
const DRACULA: Palette = {
  headings: '#bd93f9', // purple, the Dracula Claude Code accent (h1 also underlined)
  emphasis: '#ffb86c', // markup.bold, markup.italic: orange
  code: '#50fa7b', // markup.raw.inline: green
  links: '#8be9fd', // cyan, so links stand apart from purple headings
  markers: '#ff79c6', // punctuation.definition.list_item: pink
  quotes: '#9aa5ce', // markup.quote, lightened for contrast, italic
  rules: '#8b93b8', // meta.separator, lightened for contrast
}

// Per-theme changes to THEME, keyed by the `theme` setting's value. A theme
// file can't add keys of its own (Claude Code drops unknown tokens), and
// Dusk's `success` and `suggestion` color other UI, so it's named here.
// Dracula Dusk takes the Codex look: blue inline code, purple links.
const THEME_COLORS: Record<string, Partial<Palette>> = {
  'custom:dracula-dusk:dracula-dusk': { code: '#62a6ff', links: 'claude' },
}

// A /config override: a hex color or a theme key. Anything else, an empty
// field included, leaves the palette's color.
const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|[a-z]\w*)$/i

function overridesOf(options: PluginOptions): Partial<Palette> {
  const out: Partial<Palette> = {}
  for (const key of Object.keys(THEME) as (keyof Palette)[]) {
    const value = options[key]
    if (typeof value === 'string' && COLOR.test(value.trim())) out[key] = value.trim()
  }
  return out
}

// The active theme, for THEME_COLORS: read at session start, followed through
// /config, and read again before each prompt for a change made some other way.
let activeTheme: string | undefined

async function readTheme($: EngineInterface) {
  try {
    const row = (await $.config.list()).find(r => r.key === 'theme')
    activeTheme = typeof row?.value === 'string' ? row.value : undefined
  } catch {
    // Keep the last known theme.
  }
}

// A tree drawn here takes the place of Claude Code's whole reply row, so it
// draws that row's frame too: a blank line above, and a gutter that holds the
// bullet on the block opening a reply and stays blank on the others.
const GUTTER = 2
let bullet = '●'

// Claude Code's own bullet is a different glyph on macOS.
async function readBullet($: EngineInterface) {
  try {
    bullet = (await $.session.info()).platform === 'macos' ? '⏺' : '●'
  } catch {
    // Keep the last known bullet.
  }
}

// ---------- inline ----------

type Style = { bold?: boolean; italic?: boolean; strike?: boolean; code?: boolean }
type Run = { text: string; style: Style; href?: string }

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c)
const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c)
const ESCAPABLE = '\\`*_{}[]()#+-.!|~<>'

function findClose(src: string, from: number, ch: string, k: number): number {
  for (let j = from; j <= src.length - k; j++) {
    if (src[j] === '\\') {
      j++
      continue
    }
    if (src[j] === '`') {
      // skip inline code spans
      let n = 1
      while (src[j + n] === '`') n++
      const end = src.indexOf('`'.repeat(n), j + n)
      if (end !== -1) {
        j = end + n - 1
        continue
      }
    }
    if (src.startsWith(ch.repeat(k), j) && src[j - 1] !== ch && src[j + k] !== ch && !isSpace(src[j - 1])) {
      if (ch === '_' && isWordChar(src[j + k])) continue
      return j
    }
  }
  return -1
}

// Link reference definitions, `[label]: url`, by normalized label.
type Refs = ReadonlyMap<string, string>
const refKey = (label: string) => label.trim().replace(/\s+/g, ' ').toLowerCase()

// A bare URL at the start of `s`, less trailing punctuation: a `)` stays
// only when it closes a `(` in the URL.
function bareUrl(s: string): string | undefined {
  let url = /^https?:\/\/[^\s<>]+/.exec(s)?.[0]
  if (!url) return undefined
  for (;;) {
    const last = url.at(-1)!
    const open = url.split('(').length - 1
    const shut = url.split(')').length - 1
    if (/[.,:;!?'"*_~]/.test(last) || (last === ')' && shut > open)) url = url.slice(0, -1)
    else break
  }
  return /^https?:\/\/[^/]/.test(url) ? url : undefined
}

function parseInline(src: string, style: Style, out: Run[], refs: Refs, href?: string): void {
  let buf = ''
  const flush = () => {
    if (buf) out.push({ text: buf, style, href })
    buf = ''
  }

  for (let i = 0; i < src.length; i++) {
    const c = src[i]!

    if (c === '\\' && i + 1 < src.length && ESCAPABLE.includes(src[i + 1]!)) {
      buf += src[++i]
      continue
    }

    if (c === '`') {
      let n = 1
      while (src[i + n] === '`') n++
      const end = src.indexOf('`'.repeat(n), i + n)
      if (end !== -1 && src[end + n] !== '`') {
        let code = src.slice(i + n, end)
        if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ')) code = code.slice(1, -1)
        flush()
        out.push({ text: code, style: { ...style, code: true }, href })
        i = end + n - 1
        continue
      }
      buf += '`'.repeat(n)
      i += n - 1
      continue
    }

    if (c === '*' || c === '_' || c === '~') {
      let k = 1
      while (src[i + k] === c) k++
      const opensOk = !isSpace(src[i + k]) && !(c === '_' && isWordChar(src[i - 1]))
      const tooLong = c === '~' ? k !== 2 : k > 3
      if (opensOk && !tooLong) {
        const end = findClose(src, i + k, c, k)
        if (end !== -1) {
          flush()
          const inner = src.slice(i + k, end)
          const next: Style =
            c === '~'
              ? { ...style, strike: true }
              : { ...style, bold: style.bold || k >= 2, italic: style.italic || k !== 2 }
          parseInline(inner, next, out, refs, href)
          i = end + k - 1
          continue
        }
      }
      buf += c.repeat(k)
      i += k - 1
      continue
    }

    if (c === '[' && href === undefined) {
      const rest = src.slice(i)
      const m = /^\[((?:\\.|[^\]\\])+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(rest)
      if (m) {
        flush()
        parseInline(m[1]!, style, out, refs, m[2]!)
        i += m[0].length - 1
        continue
      }
      // [text][ref], [text][] and [ref]: links only when `ref` is defined.
      const r = /^\[((?:\\.|[^\]\\])+)\](?:\[((?:\\.|[^\]\\])*)\])?/.exec(rest)
      const url = r && refs.get(refKey(r[2] || r[1]!))
      if (r && url) {
        flush()
        parseInline(r[1]!, style, out, refs, url)
        i += r[0].length - 1
        continue
      }
    }

    if (c === 'h' && href === undefined && src.startsWith('http', i) && !isWordChar(src[i - 1])) {
      const url = bareUrl(src.slice(i))
      if (url) {
        flush()
        out.push({ text: url, style, href: url })
        i += url.length - 1
        continue
      }
    }

    if (c === '<' && href === undefined) {
      const m = /^<((?:https?|file):\/\/[^>\s]+)>/.exec(src.slice(i))
      if (m) {
        flush()
        out.push({ text: m[1]!, style, href: m[1]! })
        i += m[0].length - 1
        continue
      }
    }

    buf += c
  }
  flush()
}

// ---------- blocks ----------

// A list item holds its own blocks: its text, then any paragraph or fence
// indented under it. `indent` is where its content starts in the source; a
// `cont` item goes on an earlier one after a nested item, its marker blank.
type ListItem = { depth: number; marker: string; indent: number; blocks: Block[]; cont?: true }
type Block =
  | { kind: 'md'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'quote'; blocks: Block[] }
  | { kind: 'rule' }

const FENCE = /^\s{0,3}(`{3,}|~{3,})/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/
const HTML = /^\s{0,3}<\/?[a-zA-Z][\w-]*[\s>/]/
// A setext underline: `===` makes the paragraph above it an h1, `---` an h2.
const SETEXT = /^\s{0,3}(=+|-+)\s*$/
// A link reference definition, `[label]: url "title"`.
const DEF = /^\s{0,3}\[((?:\\.|[^\]\\])+)\]:\s*<?([^\s>]+)>?(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*$/

const indentOf = (line: string) => /^[ \t]*/.exec(line)![0].replace(/\t/g, '    ').length

// Drops up to n columns of leading indent.
function dedent(line: string, n: number): string {
  const lead = /^[ \t]*/.exec(line)![0]
  const cols = lead.replace(/\t/g, '    ')
  return cols.slice(Math.min(n, cols.length)) + line.slice(lead.length)
}

// The fence opening at lines[from], each line less `cut` columns of indent;
// `end` is the index of its last line.
function readFence(lines: string[], from: number, cut: number): { block: Block; end: number } {
  const at = (j: number) => (cut ? dedent(lines[j]!, cut) : lines[j]!)
  const fence = FENCE.exec(at(from))!
  const ch = fence[1]![0]!
  const len = fence[1]!.length
  const close = new RegExp(`^\\s{0,3}${ch === '`' ? '`' : '~'}{${len},}\\s*$`)
  const body = [at(from)]
  let j = from
  while (++j < lines.length) {
    body.push(at(j))
    if (close.test(at(j))) break
  }
  return { block: { kind: 'md', text: body.join('\n') }, end: Math.min(j, lines.length - 1) }
}

// `refs` collects the definitions found, which leave no block.
function parseBlocks(text: string, refs: Map<string, string>): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  let list: { items: ListItem[]; indents: number[] } | undefined
  let quote: string[] = []
  // A blank line inside a list, which may go on with a block under an item.
  let gap = false

  const flushPara = () => {
    if (para.length) blocks.push({ kind: 'para', text: para.join('\n') })
    para = []
  }
  const flushList = () => {
    if (list) blocks.push({ kind: 'list', items: list.items })
    list = undefined
  }
  const flushQuote = () => {
    if (quote.length) blocks.push({ kind: 'quote', blocks: parseBlocks(quote.join('\n'), refs) })
    quote = []
  }
  const flushAll = () => {
    flushPara()
    flushList()
    flushQuote()
  }

  // The open item (the last one or an ancestor) whose content a line indented
  // this far belongs to.
  const ownerOf = (indent: number) => {
    let depth = Infinity
    for (let j = list!.items.length - 1; j >= 0; j--) {
      const it = list!.items[j]!
      if (it.depth >= depth) continue
      if (it.indent <= indent) return it
      depth = it.depth
    }
  }
  // Adds a block under an item; under an ancestor, through a `cont` item.
  const addTo = (owner: ListItem, b: Block) => {
    let last = list!.items[list!.items.length - 1]!
    if (last !== owner) {
      last = { depth: owner.depth, marker: ' '.repeat(owner.marker.length), indent: owner.indent, blocks: [], cont: true }
      list!.items.push(last)
    }
    last.blocks.push(b)
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!

    if (line.trim() === '') {
      if (list) gap = true
      else flushAll()
      continue
    }
    const afterGap = gap
    gap = false
    const owner = list && ownerOf(indentOf(line))

    if (owner && FENCE.test(line.trimStart())) {
      // a fence indented under a list item belongs to it
      const f = readFence(lines, i, indentOf(line))
      addTo(owner, f.block)
      i = f.end
      continue
    }

    if (FENCE.test(line)) {
      flushAll()
      const f = readFence(lines, i, 0)
      blocks.push(f.block)
      i = f.end
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]!)) {
      flushAll()
      const body = [line]
      while (i + 1 < lines.length && lines[i + 1]!.includes('|') && lines[i + 1]!.trim() !== '') body.push(lines[++i]!)
      blocks.push({ kind: 'md', text: body.join('\n') })
      continue
    }

    if (HTML.test(line) && para.length === 0 && (!list || afterGap)) {
      flushAll()
      const body = [line]
      while (i + 1 < lines.length && lines[i + 1]!.trim() !== '') body.push(lines[++i]!)
      blocks.push({ kind: 'md', text: body.join('\n') })
      continue
    }

    // Only under a paragraph: after a blank line or a list, `---` is a rule.
    const setext = para.length ? SETEXT.exec(line) : null
    if (setext) {
      const text = para.map(l => l.trim()).join('\n')
      para = []
      blocks.push({ kind: 'heading', level: setext[1]![0] === '=' ? 1 : 2, text })
      continue
    }

    const heading = HEADING.exec(line)
    if (heading) {
      flushAll()
      blocks.push({ kind: 'heading', level: heading[1]!.length, text: heading[2]! })
      continue
    }

    if (RULE.test(line)) {
      flushAll()
      blocks.push({ kind: 'rule' })
      continue
    }

    const q = QUOTE.exec(line)
    if (q) {
      flushPara()
      flushList()
      quote.push(q[1]!)
      continue
    }
    flushQuote()

    // A definition can't interrupt a paragraph or an item's text.
    const def = para.length || (list && !afterGap) ? null : DEF.exec(line)
    if (def && refKey(def[1]!)) {
      if (!owner) flushList()
      const key = refKey(def[1]!)
      if (!refs.has(key)) refs.set(key, def[2]!)
      continue
    }

    const item = ITEM.exec(line)
    if (item) {
      flushPara()
      if (afterGap) flushList()
      if (!list) list = { items: [], indents: [] }
      const indent = item[1]!.replace(/\t/g, '    ').length
      while (list.indents.length && list.indents[list.indents.length - 1]! > indent) list.indents.pop()
      if (!list.indents.length || list.indents[list.indents.length - 1]! < indent) list.indents.push(indent)
      let body = item[3]!
      body = body.replace(/^\[ \]\s+/, '☐ ').replace(/^\[[xX]\]\s+/, '☑ ')
      const marker = /^\d/.test(item[2]!) ? item[2]! : '•'
      const content = indent + line.length - item[1]!.length - item[3]!.length
      list.items.push({ depth: list.indents.length - 1, marker, indent: content, blocks: [{ kind: 'para', text: body }] })
      continue
    }

    if (list && afterGap && owner) {
      // a paragraph indented under an item, after a blank line
      addTo(owner, { kind: 'para', text: line.trim() })
      continue
    }
    if (list && !afterGap) {
      // continuation (indented or lazy) of the last list item's text
      const last = list.items[list.items.length - 1]!
      const tail = last.blocks[last.blocks.length - 1]
      if (tail?.kind === 'para') tail.text += '\n' + line.trim()
      else last.blocks.push({ kind: 'para', text: line.trim() })
      continue
    }
    flushList()

    para.push(line)
  }
  flushAll()

  return blocks
}

// A reply parsed: its blocks and the links it defines. Shared through the
// cache, so never changed once made.
type Parsed = { readonly blocks: readonly Block[]; readonly refs: Refs }

// `ui.render` runs again on every redraw (scroll, resize, ...): the parse of
// a text is kept, the oldest dropped past CACHE_SIZE.
const CACHE_SIZE = 200
const parsed = new Map<string, Parsed>()

export function parse(text: string): Parsed {
  let p = parsed.get(text)
  if (!p) {
    const refs = new Map<string, string>()
    p = { blocks: parseBlocks(text, refs), refs }
    parsed.set(text, p)
    if (parsed.size > CACHE_SIZE) parsed.delete(parsed.keys().next().value!)
  }
  return p
}

// ---------- drawing ----------

// `options` holds the /config fields; a change there reloads the module.
export const register: Register = (on, options) => {
  const fixed = options.palette === 'dracula'
  const own = overridesOf(options)
  const palette = (): Palette => ({
    ...(fixed ? DRACULA : THEME),
    ...(!fixed && activeTheme ? THEME_COLORS[activeTheme] : undefined),
    ...own,
  })

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await Promise.all([fixed ? undefined : readTheme($), readBullet($)])
    return result
  })

  // Only the theme palette looks at the theme.
  if (!fixed) {
    // Picked in /config: shows at once, not only after the next prompt.
    on('config.set', { key: 'theme' }, async ($, e, next) => {
      const result = await next(e)
      if (result.deny === undefined && typeof result.value === 'string') activeTheme = result.value
      return result
    })

    // Changed some other way: caught before the next prompt.
    on('prompt.submit', async ($, e, next) => {
      await readTheme($)
      return next(e)
    })
  }

  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    // A summary row: Claude Code draws it with its ` · summary` mark.
    if (e.props.isSummary) return next(e)

    const text = e.props.text
    // Nothing to color: let Claude Code draw it as usual.
    if (!/[*_`#>\[~]|^\s*([-+]|\d+[.)])\s|https?:\/\/|\S.*\n {0,3}(=+|-+)[ \t]*$/m.test(text)) return next(e)

    const { Box, Text, Link, Markdown } = $.ui.resolve(e)
    const ink = palette()
    const columns = e.viewport?.columns ?? 80
    const { blocks, refs } = parse(text)
    if (blocks.length === 0) return next(e)

    // Code and emphasis win; struck text alone takes the muted quote color.
    const runColor = (s: Style, base?: string) => {
      if (s.code) return ink.code
      if (s.bold || s.italic) return ink.emphasis
      if (s.strike) return ink.quotes
      return base
    }

    type Base = { color?: string; bold?: boolean; italic?: boolean; underline?: boolean }
    const inline = (src: string, base: Base = {}) => {
      const runs: Run[] = []
      parseInline(src, {}, runs, refs)
      return runs.map(r => {
        const styled = (
          <Text
            color={r.href ? ink.links : runColor(r.style, base.color)}
            bold={r.style.bold || base.bold}
            italic={r.style.italic || base.italic}
            strikethrough={r.style.strike}
            underline={r.href ? true : base.underline}
          >
            {r.text}
          </Text>
        )
        return r.href ? <Link href={r.href}>{styled}</Link> : styled
      })
    }

    // `base` styles a block's plain text: a quote's color and italics.
    const drawBlock = (b: Block, base: Base = {}): RenderElement => {
      switch (b.kind) {
        case 'md':
          return <Markdown text={b.text} />
        case 'heading': {
          return (
            <Text>
              {inline(b.text, { color: ink.headings, bold: true, underline: b.level === 1, italic: b.level >= 4 })}
            </Text>
          )
        }
        case 'para':
          return <Text>{inline(b.text, base)}</Text>
        case 'quote':
          return (
            <Box flexDirection="row">
              <Text color={ink.quotes}>{'▎ '}</Text>
              <Box flexDirection="column" flexShrink={1} gap={1}>
                {b.blocks.map(c => drawBlock(c, { color: ink.quotes, italic: true }))}
              </Box>
            </Box>
          )
        case 'rule':
          return <Text color={ink.rules}>{'─'.repeat(Math.max(3, Math.min(columns - GUTTER - 2, 60)))}</Text>
        case 'list':
          return (
            <Box flexDirection="column">
              {b.items.map(it => (
                <Box flexDirection="row" paddingLeft={it.depth * 2} marginTop={it.cont ? 1 : 0}>
                  <Text color={ink.markers}>{it.marker + ' '}</Text>
                  <Box flexDirection="column" flexShrink={1} gap={1}>
                    {it.blocks.map(c => drawBlock(c, base))}
                  </Box>
                </Box>
              ))}
            </Box>
          )
      }
    }

    return (
      <Box flexDirection="row" marginTop={1}>
        <Box minWidth={GUTTER} flexShrink={0}>
          <Text>{e.props.isFirstOfReply ? bullet : ''}</Text>
        </Box>
        <Box flexDirection="column" gap={1} flexGrow={1} flexShrink={1}>
          {blocks.map(b => drawBlock(b))}
        </Box>
      </Box>
    )
  })
}
