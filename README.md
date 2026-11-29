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

| Markdown | Ink |
| --- | --- |
| Headings | purple, bold (H1 also underlined) |
| `**bold**` and `*italic*` | orange |
| `` `inline code` `` | green (blue under Dracula Dusk) |
| Links | cyan, underlined, still clickable (purple under Dracula Dusk) |
| List bullets and numbers | pink |
| Quotes and rules | muted blue-grey |

- Code blocks and tables are handed back to Claude Code's own renderer, so
  syntax highlighting is untouched.
- Replies with no Markdown in them are left alone.
- The palette is Dracula's and lives in one `COLORS` block at the top of
  [`register.tsx`](mods/markdown-ink/hooks/register.tsx). Change it to taste.
- It follows the active theme. `THEME_COLORS`, under `COLORS`, swaps colors
  for a given theme. Dracula Dusk gets blue inline code and purple links.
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
change between releases. It was built and tested on Claude Code 2.1.332.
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
