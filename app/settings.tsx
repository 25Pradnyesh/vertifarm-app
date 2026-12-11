import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, Switch, Alert, Modal } from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';
import { spacing } from '../constants/spacing';
import { radii } from '../constants/radii';
import { authService } from '../services/authService';

export default function SettingsScreen() {
  const router = useRouter();
  const [isDarkMode, setIsDarkMode] = useState(false);
  const currentUser = authService.getCurrentUser();

  // In-app confirm sheet: window.confirm is silently suppressed in embedded webviews,
  // and Alert button callbacks are unreliable on Expo Web, so one Modal serves all platforms.
  const [confirmLogoutVisible, setConfirmLogoutVisible] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      await authService.logout();
      setConfirmLogoutVisible(false);
      router.replace('/(auth)/login');
    } catch (err) {
      console.error('Logout failed:', err);
      setIsLoggingOut(false);
    }
  };

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader title="Settings" onBack={() => goBack('/more')} />

      {/* User Profile Card */}
      <Card variant="default" padding="medium" style={styles.profileCard}>
        <View style={styles.profileRow}>
          <Image
            source={{
              uri:
                currentUser?.avatarUrl ||
                'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200',
            }}
            style={styles.avatar}
          />
          <View style={styles.profileInfo}>
            <Text style={styles.profileName} numberOfLines={1}>
              {currentUser?.name || 'Greenhouse 1'}
            </Text>
            <Text style={styles.profileRole} numberOfLines={1}>
              {currentUser?.role || 'Owner'}
            </Text>
          </View>

          <Button
            title="Edit Profile"
            onPress={() => Alert.alert('Edit Profile', 'Profile editing will sync across cloud accounts.')}
            variant="secondary"
            size="small"
          />
        </View>
      </Card>

      {/* Facility & Devices Group */}
      <Text style={styles.eyebrow}>Facility & Devices</Text>
      <Card variant="default" padding="none" style={styles.groupCard}>
        {/* Farm / Greenhouse Settings */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => router.push('/farms')}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="business-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>Farm / Greenhouse Settings</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        <View style={styles.divider} />

        {/* Sensor & Device Settings */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => router.push('/sensors')}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="hardware-chip-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>Sensor & Device Settings</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </Card>

      {/* Preferences Group */}
      <Text style={styles.eyebrow}>Preferences</Text>
      <Card variant="default" padding="none" style={styles.groupCard}>
        {/* Alert Preferences */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => router.push('/(tabs)/alerts')}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="notifications-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>Alert Preferences</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        <View style={styles.divider} />

        {/* Notification Settings */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => Alert.alert('Notification Settings', 'Push and threshold SMS preferences.')}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="volume-medium-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>Notification Settings</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        <View style={styles.divider} />

        {/* Units */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => Alert.alert('Unit Preferences', 'Metric units: Celsius (°C), Percentage (%), Parts Per Million (ppm), Lux.')}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="options-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>Units</Text>
          </View>
          <View style={styles.unitsValueGroup}>
            <Text style={styles.unitsText}>°C, %, ppm</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </View>
        </TouchableOpacity>

        <View style={styles.divider} />

        {/* Dark Mode Toggle */}
        <View style={styles.menuItem}>
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="moon-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>Dark Mode</Text>
          </View>
          <Switch
            value={isDarkMode}
            onValueChange={setIsDarkMode}
            trackColor={{ false: colors.border, true: colors.lime }}
            thumbColor={isDarkMode ? colors.primary : colors.surface}
            ios_backgroundColor={colors.border}
          />
        </View>
      </Card>

      {/* Support Group */}
      <Text style={styles.eyebrow}>Support</Text>
      <Card variant="default" padding="none" style={styles.groupCard}>
        {/* Help & Support */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => Alert.alert('Help & Support', 'Documentation: https://vertifarm.io/docs\nSupport email: help@vertifarm.io')}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="help-circle-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>Help & Support</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>

        <View style={styles.divider} />

        {/* About App */}
        <TouchableOpacity
          style={styles.menuItem}
          onPress={() => Alert.alert('VertiFarm Mobile', 'Version 1.0.0\nIoT + AI Vertical Farming Platform\nBuilt for STM32 & Cloud Edge.')}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <View style={styles.menuItemLeft}>
            <View style={styles.iconDisc}>
              <Ionicons name="information-circle-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.menuItemTitle}>About App</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </TouchableOpacity>
      </Card>

      {/* Logout Button */}
      <Card
        variant="default"
        padding="medium"
        onPress={() => setConfirmLogoutVisible(true)}
        accessibilityLabel="Logout"
        style={styles.logoutCard}
      >
        <View style={styles.logoutRow}>
          <Ionicons name="log-out-outline" size={spacing.iconSizeSmall} color={colors.status.critical.primary} />
          <Text style={styles.logoutText}>Logout</Text>
        </View>
      </Card>

      <Modal
        visible={confirmLogoutVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isLoggingOut) setConfirmLogoutVisible(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <Card variant="default" padding="large" style={styles.modalCard}>
            <Text style={styles.modalTitle} accessibilityRole="header">
              Log out?
            </Text>
            <Text style={styles.modalBody}>
              You will need to sign in again to see your farm data.
            </Text>
            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => setConfirmLogoutVisible(false)}
                disabled={isLoggingOut}
                style={styles.modalButton}
              />
              <Button
                title="Logout"
                variant="dark"
                onPress={handleConfirmLogout}
                loading={isLoggingOut}
                style={styles.modalButton}
              />
            </View>
          </Card>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  profileCard: {
    marginTop: spacing.xs,
    marginBottom: spacing.sectionGap,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.pill,
    marginRight: spacing.md,
    backgroundColor: colors.surfaceSubtle,
  },
  profileInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  profileName: {
    fontSize: typography.fontSize.cardTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.xs / 2,
  },
  profileRole: {
    fontSize: typography.fontSize.label,
    color: colors.textSecondary,
  },
  eyebrow: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textMuted,
    letterSpacing: typography.letterSpacing.wide,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  groupCard: {
    paddingHorizontal: spacing.cardPadding,
    marginBottom: spacing.sectionGap,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  iconDisc: {
    width: spacing.huge - spacing.xs,
    height: spacing.huge - spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuItemTitle: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.medium,
    color: colors.textPrimary,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
  },
  unitsValueGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  unitsText: {
    fontSize: typography.fontSize.label,
    color: colors.textMuted,
  },
  logoutCard: {
    marginBottom: spacing.xxl,
  },
  logoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  logoutText: {
    fontSize: typography.fontSize.button,
    fontWeight: typography.fontWeight.semibold,
    color: colors.status.critical.primary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.screenPadding,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  modalBody: {
    marginTop: spacing.sm,
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.xl,
  },
  modalButton: {
    flex: 1,
  },
});
