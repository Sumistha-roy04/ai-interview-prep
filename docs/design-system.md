# Design system

Colours come from the interview room itself: teal wall, lamp amber, print clay. Tokens live in
`apps/web/src/app/globals.css` for both light and dark; use the classes, never raw hex.

## Colour

| Class | Use |
| --- | --- |
| `bg-background` `bg-card` `bg-muted` `bg-secondary` | page, panels, quiet fills |
| `text-foreground` `text-muted-foreground` | text |
| `bg-primary` | the action colour (amber), for buttons only |
| `text-link` | links and small icons; amber text is unreadable on white |
| `text-good` `text-warn` `text-bad` (and `/10` fills) | scores, always beside a number or word |
| `chart-1` to `chart-4` | chart series, in this order (checked for colour blindness in both modes) |

`font-display` is for headings. Text and numbers use the body font.

## Components

| Import | Props |
| --- | --- |
| `ui/page` `Page` | wraps a page's content, in place of `<main>` |
| `ui/page` `PageHeader` | `title`, `description?`, `actions?` |
| `ui/page` `EmptyState` | `icon?`, `title`, `children?`, `action?` |
| `ui/page` `Skeleton` | `className` sets the size |
| `ui/card` | `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent` |
| `ui/progress` `ScoreRing` | `value` (null = not scored yet), `max?`, `label`, `size?`, `showWord?` |
| `ui/progress` `ProgressBar` | `value`, `max?`, `label`, `valueText?`, `tone?` (`"score"` colours by value) |
| `ui/progress` `Stat` | `label`, `value`, `unit?`, `delta?`, `deltaLabel?`, `higherIsBetter?` |
| `ui/charts` `TrendChart` | `title`, `data` (`{label, [key]: number or null}[]`), `series` (`{key, name}[]`), `kind?` (`line`, `column`), `max?`, `unit?`, `height?` |
| `ui/badge` `Badge` | `variant`: `default`, `secondary`, `outline`, `good`, `warn`, `bad` |
| `ui/form` | `Input`, `Textarea`, `Select`, `Field`, `Segmented` |
| `lib/score` | `scoreTone(value, max)`, `scoreWord(value, max)`: 75% and up is strong, 50% and up is getting there |

## App frame

Pages inside the product go in `apps/web/src/app/(app)/`, which adds the sidebar, theme switch and account.
The folder name isn't part of the URL. Add the page to `components/shell/nav.ts` to list it in the sidebar.

`.stagger` on a parent brings its children in one after another; `animate-rise` and `animate-fade` do one element.
All motion is switched off for people who ask their device for less.
