import React, { ComponentProps } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { authService } from '../../services/authService';

type IconName = ComponentProps<typeof Ionicons>['name'];

export default function MoreScreen() {
  const router = useRouter();

  const user = authService.getCurrentUser();

  const menuItems: { title: string; subtitle: string; icon: IconName; route: string }[] = [
    {
      title: 'Sensor Status',
      subtitle: 'View active hardware devices and heartbeats',
      icon: 'hardware-chip-outline',
      route: '/sensors',
    },
    {
      title: 'My Farms',
      subtitle: 'Manage farm locations and greenhouses',
      icon: 'business-outline',
      route: '/farms',
    },
    {
      title: 'Recommendations',
      subtitle: 'Agronomic suggestions and care tips',
      icon: 'bulb-outline',
      route: '/recommendations',
    },
    {
      title: 'History',
      subtitle: 'Review past telemetry, scans, and alerts',
      icon: 'time-outline',
      route: '/history',
    },
    {
      title: 'Settings',
      subtitle: 'Thresholds, units, preferences, and account',
      icon: 'settings-outline',
      route: '/settings',
    },
  ];

  return (
    <ScreenContainer scroll={true} padding={true} tabBarInset>
      <View style={styles.header}>
        <Text style={styles.title}>More</Text>
      </View>

      {/* Profile */}
      <Card
        variant="hero"
        padding="large"
        style={styles.profileCard}
        onPress={() => router.push('/settings')}
        accessibilityLabel="Open account settings"
      >
        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(user?.name || 'Grower').charAt(0).toUpperCase()}
            </Text>
          </View>
          <View style={styles.profileText}>
            <Text style={styles.profileName}>{user?.name || 'Grower'}</Text>
            <Text style={styles.profileMeta}>
              {user?.role || 'Farm Manager'} · {user?.farmName || 'Greenhouse 1'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.lime} />
        </View>
      </Card>

      <Text style={styles.eyebrow}>Farm tools</Text>
      <Card variant="default" padding="none" style={styles.menuCard}>
        {menuItems.map((item, index) => (
          <TouchableOpacity
            key={item.title}
            style={[styles.menuRow, index < menuItems.length - 1 && styles.menuRowDivider]}
            onPress={() => router.push(item.route as any)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityHint={item.subtitle}
          >
            <View style={styles.iconCircle}>
              <Ionicons name={item.icon} size={20} color={colors.primary} />
            </View>

            <View style={styles.menuTextContainer}>
              <Text style={styles.menuTitle}>{item.title}</Text>
              <Text style={styles.menuSubtitle} numberOfLines={1}>
                {item.subtitle}
              </Text>
            </View>

            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ))}
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  title: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.tight,
    color: colors.textPrimary,
  },
  profileCard: {
    marginBottom: spacing.sectionGap,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.onLime,
  },
  profileText: {
    flex: 1,
    marginLeft: spacing.lg,
  },
  profileName: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textInverse,
  },
  profileMeta: {
    fontSize: typography.fontSize.caption,
    color: colors.textInverse,
    opacity: 0.75,
    marginTop: 2,
  },
  eyebrow: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: typography.letterSpacing.wide,
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  menuCard: {
    marginBottom: spacing.xxl,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.cardPadding,
  },
  menuRowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  iconCircle: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextContainer: {
    flex: 1,
    marginLeft: spacing.md,
    marginRight: spacing.sm,
  },
  menuTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  menuSubtitle: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
  },
});
