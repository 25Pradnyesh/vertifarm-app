/**
 * VertiFarm Spacing System
 * Consistent spacing scale matching design-reference.png
 */

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
  massive: 48,

  // Semantic aliases for common use cases
  cardPadding: 18,
  cardGap: 12,
  screenPadding: 20,
  sectionGap: 28,
  listItemGap: 12,
  buttonPadding: 16,
  inputPadding: 16,
  iconSize: 24,
  iconSizeLarge: 32,
  iconSizeSmall: 20,
  iconButton: 44, // Round header icon buttons (min touch target)
  brandMark: 80,
  formMaxWidth: 440,
  inputMinHeight: 60,
  outlineWidth: 1,
  tabBarHeight: 64,
  tabBarClearance: 112, // Bottom scroll padding so content clears the floating tab bar
};

export type Spacing = typeof spacing;
