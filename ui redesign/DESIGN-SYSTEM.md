# VertiFarm "Moss" design system

Visual reference: `UI INSPO/` (MOSS plant-ID concept, Agrotech field app, journal app, earthy palettes).
Everything lives in `constants/` and `components/ui/`. Screens never hardcode hex values or spacing.

## Palette (`constants/colors.ts`)
| Role | Token | Value |
|---|---|---|
| Canvas | `background` | `#F3F2ED` warm stone |
| Cards | `surface` | `#FFFFFF` |
| Inset rows inside cards | `surfaceSubtle` | `#F7F6F1` |
| Ink / dark surfaces | `primary` | `#1B3B2B` forest |
| Accent: CTAs, chips, active tab, capture button | `lime` | `#D3E97A` |
| Accent pressed / progress | `limeDeep` | `#B5CF52` |
| Tinted selection | `limeSoft` | `#EEF5D2` |
| Text on lime | `onLime` | `#1B3B2B` |
| Camera / photo darks | `ink`, `scrim`, `scrimLight`, `glass`, `glassBorder` | |
| Status | `status.{healthy,warning,critical,offline,info}` | unchanged semantics, always shown as dot + label |

## Shape and space
- Cards: radius `radii.card` (24), no border, soft shadow (`Card` default). Hero/media: `radii.cardLarge` (28) / `radii.sheet` (32).
- Buttons, chips, badges, tab bar: pills (`radii.pill`).
- Inputs: radius `radii.input` (16), white fill, 1px `border`.
- Screen padding 20, card padding 18, section gap 28.

## Type (`constants/typography.ts`)
System sans. Screen titles 30/bold, -0.5 tracking. Hero numbers `display` 48. Section titles 19/semibold.
Eyebrow labels 11/semibold uppercase, tracking 0.5, `textMuted`.

## Components
- `Button`: `primary` = lime pill with forest text (main CTA). `dark` = forest pill. `secondary` = white pill with border. `outline`, `ghost`.
- `Card`: `default` (white, soft shadow), `elevated` (deeper shadow), `subtle` (inset stone), `outline`, `hero` (forest).
- `Badge`: pill with status dot + label.
- `IconButton`: 44px round. `light` (white disc), `glass` (on photos), `lime`.
- `ScreenHeader`: back IconButton, centered title, optional right element. Use on every stack screen.
- `ScreenContainer`: pass `tabBarInset` on tab screens so content clears the floating tab bar.
- Tab bar: floating forest pill, icon-only, active icon sits in a lime pill.

## Patterns
- Match/confidence: lime pill ("96% match") overlapping the bottom edge of a photo.
- Evidence rows: icon + label left, small muted verdict + status dot right, inside one white card, hairline dividers.
- Camera: full-bleed dark, lime corner frame, round lime capture button, glass icon buttons.
- Lists: white card per row, 48px rounded thumbnail or tinted icon disc, chevron right.
