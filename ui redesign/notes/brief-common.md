# VertiFarm UI redesign — brief for a delegated agent

Repo: D:\farm-app (Expo SDK 57, React Native 0.86, expo-router, TypeScript strict). Read AGENTS.md rules 3-5.
Task: restyle ONLY the files assigned to you so they match the new "Moss" design system. Presentation only.

Read first:
- D:\farm-app\ui redesign\DESIGN-SYSTEM.md  (the system: tokens, components, patterns)
- constants/colors.ts, radii.ts, spacing.ts, typography.ts (already updated; you may NOT edit them)
- components/ui/*.tsx (Button, Card, Badge, IconButton, ScreenHeader, ScreenContainer; do NOT edit them)
- Visual references: D:\farm-app\UI INSPO\*.jpg (MOSS plant-ID concept = soft white cards, lime pill accents, round icon buttons, generous spacing; Agrotech = photo heroes, data chips, dark pill nav)
- Already-redesigned example to match: app/(tabs)/_layout.tsx (floating tab bar)

Hard rules:
- Do not change behaviour: keep every service call, state, effect, handler, route push, param, accessibility label and loading/error/empty state. Only JSX structure for layout and StyleSheet styles may change.
- No new dependencies. No hardcoded hex/rgba colors: use `colors.*` tokens. Use `spacing.*`, `radii.*`, `typography.*`.
- Stack screens: replace the hand-rolled back-arrow header with `<ScreenHeader title=... onBack={() => router.back()} right={...} />` (keep any existing right-side action, as an `IconButton`).
- Tab screens (`app/(tabs)/*`): pass `tabBarInset` to ScreenContainer.
- Cards: white, radius 24, no borders (use `Card`), rows inside cards separated by hairline `colors.divider`. Status always dot + label (use `Badge`).
- Main CTA = `<Button variant="primary">` (lime pill). Secondary = `variant="secondary"`.
- Lime (`colors.lime` / `limeSoft`) for selected chips/segments/progress; forest `colors.primary` for hero cards and strong ink.
- Section titles 19 semibold; eyebrow labels uppercase 11 semibold `textMuted` letterSpacing 0.5.
- Strict TypeScript, no `any`. Keep file formatting style (2 spaces, single quotes, semicolons). No trailing whitespace.
- Do NOT touch any file outside your assignment. Do NOT run git commands that modify anything. Do not start Expo (it is already running on :8081).
- When done, run `npx tsc --noEmit` from D:\farm-app and fix errors in YOUR files only.
- Finish by writing a short report (files changed, what changed, anything left) to the report path given in your assignment.
