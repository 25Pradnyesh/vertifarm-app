# VertiFarm UI redesign ("Moss")

Presentation-only redesign of every screen, based on `UI INSPO/` (MOSS plant-ID concept, Agrotech field app, journal app, earthy palettes).
Routing, services, types, auth guards and screen behaviour are unchanged.

## Contents
- `DESIGN-SYSTEM.md`: tokens, components and patterns.
- `screenshots/before/`, `screenshots/after/`: all 18 screens at 390×844 (Expo Web, @2x).
- `screenshots/compare/`: before | after, side by side, per screen.
- Redesigned source: in place in `app/`, `components/ui/`, `components/charts/` and `constants/` (see the redesign commit for the full diff).
- `notes/`: reports from the delegated agents.

## Who did what
| Area | Agent |
|---|---|
| Design tokens, `Button`/`Card`/`Badge`/`ScreenContainer`, new `IconButton` + `ScreenHeader`, floating tab bar | Claude |
| Splash, login, signup, dashboard, AI scan tab, AI camera, AI result, More | Claude |
| Analytics, live data, history, recommendations, both SVG charts | Codex (`codex exec`) |
| Alerts tab, alert details, sensor status, add sensor, farms, settings | Antigravity (`agy`) |
| Integration, behaviour audit, validation, screenshots | Claude |

## Validation
- `npx tsc --noEmit`: exit 0.
- `git diff --check`: exit 0.
- All 18 routes rendered in Expo Web (`CI=false npx expo start --web`) and captured with a headless Chrome script.

## Known limits
- Some mock scan/sample image URLs fail to load, so a few image slots show placeholders (same as before).
- Native iOS/Android rendering was not checked, only Expo Web.
