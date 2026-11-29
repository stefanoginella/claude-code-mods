# claude-code-mods

Small mods and themes for the [Claude Code](https://code.claude.com) terminal.
Two so far: **markdown-ink**, which gives Markdown some color, and
**Dracula Contrast**, a Dracula theme you can read at a glance.

![A Claude Code reply drawn by markdown-ink](assets/markdown-ink.svg)

## markdown-ink

Out of the box, a heading, a bold word and plain text all come out in the same
color. markdown-ink redraws Claude's replies so each kind of Markdown gets its
own ink:

| Markdown | Ink |
| --- | --- |
| Headings | purple, bold (H1 also underlined) |
| `**bold**` and `*italic*` | orange |
| `` `inline code` `` | green |
| Links | cyan, underlined, still clickable |
| List bullets and numbers | pink |
| Quotes and rules | muted blue-grey |

- Code blocks and tables are handed back to Claude Code's own renderer, so
  syntax highlighting is untouched.
- Replies with no Markdown in them are left alone.
- The palette is Dracula's and lives in one `COLORS` block at the top of
  [`register.tsx`](mods/markdown-ink/hooks/register.tsx). Change it to taste.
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

## Install

At the Claude Code prompt:

```
/plugin install markdown-ink --marketplace stefanoginella/claude-code-mods
/plugin install dracula-contrast --marketplace stefanoginella/claude-code-mods
```

Answer `y` to add the marketplace and pick a scope. markdown-ink starts drawing
with the next reply. For the theme, run `/theme` and pick **Dracula Contrast**.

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

[MIT](LICENSE). Dracula Contrast is derived from
[dracula/claude-code-cli](https://github.com/dracula/claude-code-cli), also MIT
([notice](mods/dracula-contrast/LICENSE-DRACULA)). The Markdown colors follow
[Dracula for Sublime](https://github.com/dracula/sublime). The previews above
are drawn from the plugins' real color values.
