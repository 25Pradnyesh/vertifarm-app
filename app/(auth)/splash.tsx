import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ImageBackground } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';

export default function SplashScreen() {
  const router = useRouter();

  return (
    <ImageBackground
      source={{
        uri: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?w=1200',
      }}
      style={styles.background}
      resizeMode="cover"
      accessibilityIgnoresInvertColors
    >
      <View style={styles.scrim} />
      <SafeAreaView style={styles.container}>
        {/* Brand */}
        <View style={styles.brandRow}>
          <View style={styles.logoDisc}>
            <Ionicons name="leaf" size={18} color={colors.onLime} />
          </View>
          <Text style={styles.brandTitle}>VertiFarm</Text>
        </View>

        {/* Headline + CTA */}
        <View style={styles.bottom}>
          <Text style={styles.eyebrow}>Precision vertical farming</Text>
          <Text style={styles.headline}>Smarter farming,{'\n'}healthier tomorrow.</Text>
          <Text style={styles.body}>
            Live climate readings, early alerts and AI leaf scans for every rack in your farm.
          </Text>

          <View style={styles.paginationRow}>
            <View style={[styles.dash, styles.activeDash]} />
            <View style={styles.dash} />
            <View style={styles.dash} />
          </View>

          <TouchableOpacity
            style={styles.ctaCard}
            onPress={() => router.push('/(auth)/login')}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel="Get started"
          >
            <Text style={styles.tagline}>Monitor. Analyze. Grow better.</Text>
            <View style={styles.arrowButton}>
              <Ionicons name="arrow-forward" size={20} color={colors.textInverse} />
            </View>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ImageBackground>
  );
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
    backgroundColor: colors.primary,
  },
  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.scrim,
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screenPadding,
    paddingVertical: spacing.lg,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  logoDisc: {
    width: 36,
    height: 36,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: typography.fontSize.cardTitle + 1,
    fontWeight: typography.fontWeight.bold,
    color: colors.textInverse,
    letterSpacing: typography.letterSpacing.tight,
  },
  bottom: {
    gap: spacing.md,
  },
  eyebrow: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: typography.letterSpacing.wide * 2,
    textTransform: 'uppercase',
    color: colors.lime,
  },
  headline: {
    fontSize: typography.fontSize.largeMetric,
    lineHeight: typography.fontSize.largeMetric * 1.1,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.display,
    color: colors.textInverse,
  },
  body: {
    fontSize: typography.fontSize.bodyLarge,
    lineHeight: typography.fontSize.bodyLarge * typography.lineHeight.relaxed,
    color: colors.textInverse,
    opacity: 0.85,
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
  },
  dash: {
    width: 14,
    height: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.glassBorder,
  },
  activeDash: {
    width: 28,
    backgroundColor: colors.lime,
  },
  ctaCard: {
    marginTop: spacing.sm,
    backgroundColor: colors.lime,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    paddingLeft: spacing.xxl,
    paddingRight: spacing.sm,
    borderRadius: radii.pill,
  },
  tagline: {
    fontSize: typography.fontSize.button,
    fontWeight: typography.fontWeight.semibold,
    color: colors.onLime,
  },
  arrowButton: {
    width: 48,
    height: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
