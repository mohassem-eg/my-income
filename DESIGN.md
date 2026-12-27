# My Income and Zakat — design identity

One written identity for every screen. Anything that does not fit here is a bug,
not a style choice.

## Voice
Arabic, right to left, first person, plain words. The app talks to one person:
a doctor who checks his income on a phone between patients. Nothing shouts.
Numbers are the loudest thing on every screen; labels are quiet.

## Surface
Light and cheerful. The page is a soft blue-grey, cards are pure white, colour
comes from the section and from the numbers, never from large dark blocks.

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#F4F6FB` | page |
| `--bg-2` | `#EAEFF8` | page gradient end |
| `--card` | `#FFFFFF` | every card and sheet |
| `--card-2` | `#F7F9FD` | nested panels, inputs |
| `--line` | `#E3E9F3` | hairlines, input borders |
| `--line-2` | `#D2DBEA` | dashed dividers, stronger borders |
| `--ink` | `#0F172A` | headings, amounts |
| `--ink-2` | `#334155` | body text |
| `--muted` | `#64748B` | captions, hints (min 12px) |
| `--accent` | `#F5B301` | the sun, primary buttons, the active tab |
| `--green` | `#16A34A` | income, done, positive |
| `--pink` | `#E11D6E` | expenses |
| `--blue` | `#2563EB` | sources |
| `--purple` | `#6D28D9` | zakat |
| `--amber` | `#B45309` | notes, reports |

Section colours are only ever used as: a filled icon chip, a card top tint, a
tab, or a number. Never as body text on white below 4.5:1.

## Type
Cairo, one family. Sizes step by 2 and nothing below 12px.

| Role | Size / weight |
| --- | --- |
| Page title | 20 / 900 |
| Card title | 15 / 800 |
| Hero number | 34 / 900 (tabular) |
| Amount in a row | 16 / 800 (tabular) |
| Body / label | 13.5 / 700 |
| Caption | 12 / 700 |

Long Arabic labels wrap; they never push an amount out of its column. An amount
keeps a fixed column and its own line if the label needs two.

## Space and shape
- Spacing scale: 4, 8, 12, 16, 24. Screen padding 16.
- Radii: cards 20, rows and inputs 14, pills 999.
- Shadow: `0 6px 18px rgba(15,23,42,.06)` on cards, `0 10px 26px rgba(15,23,42,.10)` on sheets.
- Touch targets: 44px minimum height for anything tappable.

## Components
- **Section tabs**: coloured pills along the top, one per section, active filled with its own colour and dark text.
- **Stat card**: white card, coloured icon chip, small label, big number, small caption.
- **Row**: label on the right, amount column on the left, hairline between rows.
- **Amount box**: white, 1px border, 44px tall, tabular numerals, empty when there is no value (never a 0 he did not type).
- **Pin**: outline pill «تثبيت»; filled when on, text «مثبّت».
- **Save state**: one small pill at the bottom, «بيتحفظ…» then «اتحفظ».
- **Empty state**: the sun mark, one line of what is missing, one button.

## Rules that outrank taste
- Money figures never share a card with notes, marks or expenses.
- No data is shown as `—`, never as `0`.
- Every number on screen must equal the number in the database.
