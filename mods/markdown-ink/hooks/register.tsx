import type { EngineInterface, Register } from 'claude-code'

// markdown-ink: colored Markdown in Claude Code's terminal replies.
// The palette is Dracula's (draculatheme.com). Edit these to taste.
const COLORS = {
  h1: '#bd93f9', // purple, the Dracula Claude Code accent (h1 also underlined)
  h2: '#bd93f9',
  h3: '#bd93f9',
  bold: '#ffb86c', // markup.bold: orange
  italic: '#ffb86c', // markup.italic: orange
  boldItalic: '#ffb86c',
  code: '#50fa7b', // markup.raw.inline: green
  link: '#8be9fd', // cyan, so links stand apart from purple headings
  marker: '#ff79c6', // punctuation.definition.list_item: pink
  quote: '#9aa5ce', // markup.quote, lightened for contrast, italic
  rule: '#8b93b8', // meta.separator, lightened for contrast
}

// Per-theme changes on top of COLORS, keyed by the `theme` setting's value.
// Dracula Dusk takes the Codex look: blue inline code, purple links.
const THEME_COLORS: Record<string, Partial<typeof COLORS>> = {
  'custom:dracula-dusk:dracula-dusk': { code: '#62a6ff', link: '#bd93f9' },
}

// The active theme, read at session start, kept current on every change
// through /config, and read again before each prompt in case /theme changed
// it some other way.
let activeTheme: string | undefined

async function readTheme($: EngineInterface) {
  try {
    const row = (await $.config.list()).find(r => r.key === 'theme')
    activeTheme = typeof row?.value === 'string' ? row.value : undefined
  } catch {
    // Keep the last known theme.
  }
}

const palette = () => ({ ...COLORS, ...(activeTheme ? THEME_COLORS[activeTheme] : undefined) })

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

function parseInline(src: string, style: Style, out: Run[], href?: string): void {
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
          parseInline(inner, next, out, href)
          i = end + k - 1
          continue
        }
      }
      buf += c.repeat(k)
      i += k - 1
      continue
    }

    if (c === '[' && href === undefined) {
      const m = /^\[((?:\\.|[^\]\\])+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(src.slice(i))
      if (m) {
        flush()
        parseInline(m[1]!, style, out, m[2]!)
        i += m[0].length - 1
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

type ListItem = { depth: number; marker: string; text: string }
type Block =
  | { kind: 'md'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'para'; text: string }
  | { kind: 'list'; items: ListItem[] }
  | { kind: 'quote'; text: string }
  | { kind: 'rule' }

const FENCE = /^\s{0,3}(`{3,}|~{3,})/
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/
const RULE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/
const QUOTE = /^\s{0,3}>\s?(.*)$/
const TABLE_SEP = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/
const HTML = /^\s{0,3}<\/?[a-zA-Z][\w-]*[\s>/]/

function parseBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let para: string[] = []
  let list: { items: ListItem[]; indents: number[] } | undefined
  let quote: string[] = []

  const flushPara = () => {
    if (para.length) blocks.push({ kind: 'para', text: para.join('\n') })
    para = []
  }
  const flushList = () => {
    if (list) blocks.push({ kind: 'list', items: list.items })
    list = undefined
  }
  const flushQuote = () => {
    if (quote.length) blocks.push({ kind: 'quote', text: quote.join('\n') })
    quote = []
  }
  const flushAll = () => {
    flushPara()
    flushList()
    flushQuote()
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!

    if (line.trim() === '') {
      flushAll()
      continue
    }

    const fence = FENCE.exec(line)
    if (fence) {
      flushAll()
      const ch = fence[1]![0]!
      const len = fence[1]!.length
      const close = new RegExp(`^\\s{0,3}${ch === '`' ? '`' : '~'}{${len},}\\s*$`)
      const body = [line]
      while (++i < lines.length) {
        body.push(lines[i]!)
        if (close.test(lines[i]!)) break
      }
      blocks.push({ kind: 'md', text: body.join('\n') })
      continue
    }

    if (line.includes('|') && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]!)) {
      flushAll()
      const body = [line]
      while (i + 1 < lines.length && lines[i + 1]!.includes('|') && lines[i + 1]!.trim() !== '') body.push(lines[++i]!)
      blocks.push({ kind: 'md', text: body.join('\n') })
      continue
    }

    if (HTML.test(line) && para.length === 0 && !list) {
      flushAll()
      const body = [line]
      while (i + 1 < lines.length && lines[i + 1]!.trim() !== '') body.push(lines[++i]!)
      blocks.push({ kind: 'md', text: body.join('\n') })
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

    const item = ITEM.exec(line)
    if (item) {
      flushPara()
      if (!list) list = { items: [], indents: [] }
      const indent = item[1]!.replace(/\t/g, '    ').length
      while (list.indents.length && list.indents[list.indents.length - 1]! > indent) list.indents.pop()
      if (!list.indents.length || list.indents[list.indents.length - 1]! < indent) list.indents.push(indent)
      let body = item[3]!
      body = body.replace(/^\[ \]\s+/, '☐ ').replace(/^\[[xX]\]\s+/, '☑ ')
      const marker = /^\d/.test(item[2]!) ? item[2]! : '•'
      list.items.push({ depth: list.indents.length - 1, marker, text: body })
      continue
    }

    if (list) {
      // continuation (indented or lazy) of the last list item
      const last = list.items[list.items.length - 1]!
      last.text += '\n' + line.trim()
      continue
    }

    para.push(line)
  }
  flushAll()

  return blocks
}

// ---------- drawing ----------

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await Promise.all([readTheme($), readBullet($)])
    return result
  })

  on('config.set', { key: 'theme' }, async ($, e, next) => {
    const result = await next(e)
    if (result.deny === undefined && typeof result.value === 'string') activeTheme = result.value
    return result
  })

  on('prompt.submit', async ($, e, next) => {
    await readTheme($)
    return next(e)
  })

  on('ui.render', { component: 'AssistantMessage' }, ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)

    const text = e.props.text
    // Nothing to color: let Claude Code draw it as usual.
    if (!/[*_`#>\[~]|^\s*([-+]|\d+[.)])\s/m.test(text)) return next(e)

    const { Box, Text, Link, Markdown } = $.ui.resolve(e)
    const COLORS = palette()
    const columns = e.viewport?.columns ?? 80

    const runColor = (s: Style, base?: string) => {
      if (s.code) return COLORS.code
      if (s.bold && s.italic) return COLORS.boldItalic
      if (s.bold) return COLORS.bold
      if (s.italic) return COLORS.italic
      return base
    }

    const inline = (src: string, base: { color?: string; bold?: boolean; italic?: boolean; underline?: boolean } = {}) => {
      const runs: Run[] = []
      parseInline(src, {}, runs)
      return runs.map(r => {
        const styled = (
          <Text
            color={r.href ? COLORS.link : runColor(r.style, base.color)}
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

    const drawBlock = (b: Block) => {
      switch (b.kind) {
        case 'md':
          return <Markdown text={b.text} />
        case 'heading': {
          const color = b.level === 1 ? COLORS.h1 : b.level === 2 ? COLORS.h2 : COLORS.h3
          return (
            <Text>
              {inline(b.text, { color, bold: true, underline: b.level === 1, italic: b.level >= 4 })}
            </Text>
          )
        }
        case 'para':
          return <Text>{inline(b.text)}</Text>
        case 'quote':
          return (
            <Box flexDirection="row">
              <Text color={COLORS.quote}>{'▎ '}</Text>
              <Box flexDirection="column" flexShrink={1}>
                <Text>{inline(b.text, { color: COLORS.quote, italic: true })}</Text>
              </Box>
            </Box>
          )
        case 'rule':
          return <Text color={COLORS.rule}>{'─'.repeat(Math.max(3, Math.min(columns - GUTTER - 2, 60)))}</Text>
        case 'list':
          return (
            <Box flexDirection="column">
              {b.items.map(it => (
                <Box flexDirection="row" paddingLeft={it.depth * 2}>
                  <Text color={COLORS.marker}>{it.marker + ' '}</Text>
                  <Box flexDirection="column" flexShrink={1}>
                    <Text>{inline(it.text)}</Text>
                  </Box>
                </Box>
              ))}
            </Box>
          )
      }
    }

    const blocks = parseBlocks(text)
    if (blocks.length === 0) return next(e)

    return (
      <Box flexDirection="row" marginTop={1}>
        <Box minWidth={GUTTER} flexShrink={0}>
          <Text>{e.props.isFirstOfReply ? bullet : ''}</Text>
        </Box>
        <Box flexDirection="column" gap={1} flexGrow={1} flexShrink={1}>
          {blocks.map(drawBlock)}
        </Box>
      </Box>
    )
  })
}
