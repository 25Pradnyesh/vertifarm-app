# Moss redesign for data and analytics

- [Analytics](../../app/(tabs)/analytics.tsx) adds a headline for the latest normalized value of the selected metric. The range dropdown opens a stone segmented track with a lime selection, and the screen clears the floating tab bar.
- [Live Data](../../app/live-data/[metric].tsx) pairs the latest reading with its status, moves the range control into the white trend card, and puts Min, Max, and Avg in three white stat cards.
- [History](../../app/history.tsx) uses the shared stack header, lime date and tab selections, divided alert rows, and a lime archive button.
- [Recommendations](../../app/recommendations.tsx) uses the shared stack header, a segmented tab track, and white cards with token-based category accents.
- [SingleMetricChart](../../components/charts/SingleMetricChart.tsx) and [MultiMetricChart](../../components/charts/MultiMetricChart.tsx) use soft divider gridlines, rounded strokes, muted axis text, and lime endpoints outlined in forest.

Service calls, navigation, chart props, and the behavior of the range controls are preserved.

## Validation

- `npx tsc --noEmit` via Command Prompt exited 0 with no output.
- `git diff --check` exited 0. The repository-wide run emitted LF-to-CRLF notices outside the assignment. The run scoped to the six source files exited 0 with no output.
- The running Expo server on port 8081 served the non-lazy web bundle with HTTP 200.

## Remaining verification

The browser connection was unavailable, so mobile-width rendering and live interactions could not be checked visually.
