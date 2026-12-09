# claude-code-mods

Small mods and themes for the [Claude Code](https://code.claude.com) terminal.
So far: **markdown-ink**, which gives Markdown some color, and two Dracula
themes: **Dracula Contrast**, which you can read at a glance, and
**Dracula Dusk**, a softer, muted take.

![A Claude Code reply drawn by markdown-ink](assets/markdown-ink.svg)

## markdown-ink

Out of the box, a heading, a bold word and plain text all come out in the same
color. markdown-ink redraws Claude's replies so each kind of Markdown gets its
own ink:

| Markdown | Theme color | Under Dracula Contrast |
| --- | --- | --- |
| Headings, `#` or underlined with `===`/`---` | `claude`, bold (H1 also underlined) | purple |
| `**bold**` and `*italic*` | `warning` | orange |
| `` `inline code` `` | `success` | green |
| Links, reference-style and bare URLs too | `suggestion`, underlined, still clickable | cyan |
| List bullets and numbers | `remember` | pink |
| Quotes, and `~~struck~~` text | `inactive` | muted blue-grey |
| Rules | `promptBorder` | muted blue-grey |

- The colors follow the active theme, light ones included: each kind of ink
  takes one of the theme's own colors, named in the table.
- Dracula Dusk gets blue inline code and purple links. A theme file can't add
  colors of its own, and Dusk's `success` and `suggestion` color other parts
  of Claude Code, so markdown-ink spots Dusk and swaps those two itself.
- To get the Dracula look on any theme, set **Palette** to `dracula` in
  `/config`: Contrast's colors in the table, whatever the theme.
- Each kind of ink also has its own color field in `/config`. It takes a hex
  color such as `#62a6ff` or a theme key such as `error`, and wins over the
  palette. Leave it empty to keep the palette's.
- Code blocks and tables are handed back to Claude Code's own renderer, so
  syntax highlighting is untouched.
- Replies with no Markdown in them are left alone.
- Terminal only. The desktop app draws replies its own way.

## Dracula Contrast

![Dracula next to Dracula Contrast](assets/dracula-contrast.svg)

The official [Dracula theme for Claude Code](https://draculatheme.com/claude-code-cli)
uses Dracula's "comment" blue for every piece of secondary text, which is hard
to read on a dark background. Dracula Contrast keeps the palette and lifts the
weak spots towards Claude Code's default dark theme:

| What | Dracula | Dracula Contrast | Contrast |
| --- | --- | --- | --- |
| Dim text | `#6272a4` | `#9aa5ce` | 3.0 → 5.8 |
| Prompt border | `#6272a4` | `#8b93b8` | 3.0 → 4.6 |
| Separators | `#44475a` | `#5c6080` | 1.5 → 2.3 |

Diffs also use the default dark theme's stronger greens and reds. Contrast is
measured against a `#282c34` terminal background.

## Dracula Dusk

![Dracula Contrast next to Dracula Dusk](assets/dracula-dusk.svg)

Dracula Dusk keeps Dracula's accents and quiets everything around them. Dim
text and separators turn neutral grey, the prompt row is a flat grey, text is
Dracula's off-white, and diffs sit on dark, muted greens and reds with only a
faint word highlight:

| What | Dracula Contrast | Dracula Dusk |
| --- | --- | --- |
| Text | `#ffffff` | `#f8f8f2` |
| Dim text | `#9aa5ce` (5.8) | `#7f8186` (3.6) |
| Separators | `#5c6080` (2.3) | `#55575c` (1.9) |
| Prompt row | `#3e4157` | `#363639` |
| Added lines | `#225c2b` | `#1f3527` |
| Removed lines | `#7a2936` | `#43211d` |

Dim text stays a little brighter than stock Dracula's (3.0). Text on the darker
diff rows reads more easily, but the rows stand out less from the page.

With markdown-ink installed, replies under Dusk get blue inline code and purple
links, as in the preview's reply line.

## Install

At the Claude Code prompt:

```
/plugin install markdown-ink --marketplace stefanoginella/claude-code-mods
/plugin install dracula-contrast --marketplace stefanoginella/claude-code-mods
/plugin install dracula-dusk --marketplace stefanoginella/claude-code-mods
```

Answer `y` to add the marketplace and pick a scope. markdown-ink starts drawing
with the next reply. For a theme, run `/theme` and pick **Dracula Contrast** or **Dracula Dusk**.

markdown-ink is a hooks module, an early-access Claude Code feature that may
change between releases. It was built and tested on Claude Code 2.1.339.
Custom themes need 2.1.118 or newer.

## Develop

```
claude plugin validate .
claude plugin test mods/markdown-ink
```

Each mod is a plugin in its own folder under `mods/`, listed in
[`.claude-plugin/marketplace.json`](.claude-plugin/marketplace.json).

## Credits and license

[MIT](LICENSE). Dracula Contrast and Dracula Dusk are derived from
[dracula/claude-code-cli](https://github.com/dracula/claude-code-cli), also MIT
([notice](mods/dracula-contrast/LICENSE-DRACULA)). The Markdown colors follow
[Dracula for Sublime](https://github.com/dracula/sublime). The previews above
are drawn from the plugins' real color values.
