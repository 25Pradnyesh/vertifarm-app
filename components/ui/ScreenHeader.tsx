import React, { ReactNode } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { IconButton } from './IconButton';

interface ScreenHeaderProps {
  title: string;
  onBack?: () => void;
  /** Optional right-side element, usually an IconButton. */
  right?: ReactNode;
  /** Use on dark/photo backgrounds. */
  tone?: 'light' | 'dark';
}

/** Centered title between round icon buttons (MOSS / journal references). */
export function ScreenHeader({ title, onBack, right, tone = 'light' }: ScreenHeaderProps) {
  const dark = tone === 'dark';
  return (
    <View style={styles.row}>
      <View style={styles.side}>
        {onBack && (
          <IconButton
            icon="arrow-back"
            onPress={onBack}
            accessibilityLabel="Go back"
            variant={dark ? 'glass' : 'light'}
          />
        )}
      </View>
      <Text
        style={[styles.title, dark && styles.titleDark]}
        numberOfLines={1}
        accessibilityRole="header"
      >
        {title}
      </Text>
      <View style={[styles.side, styles.sideRight]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  side: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    justifyContent: 'center',
  },
  sideRight: {
    alignItems: 'flex-end',
  },
  title: {
    flex: 1,
    textAlign: 'center',
    fontSize: typography.fontSize.navTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  titleDark: {
    color: colors.textInverse,
  },
});
