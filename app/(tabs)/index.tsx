import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { sensorService } from '../../services/sensorService';
import { sensorAlertMonitor } from '../../services/sensorAlertMonitor';
import { authService } from '../../services/authService';
import { TelemetrySummary, MetricType, AlertItem } from '../../types';

function greetingForNow(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function DashboardScreen() {
  const router = useRouter();
  const [telemetry, setTelemetry] = useState<TelemetrySummary[]>([]);
  const [activeAlerts, setActiveAlerts] = useState<AlertItem[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [healthStatus, setHealthStatus] = useState({
    status: 'healthy' as 'healthy' | 'warning' | 'critical',
    message: 'Checking your farm…',
  });
  const userName = authService.getCurrentUser()?.name || 'Grower';
  const initials = userName
    .split(' ')
    .map((part) => part.charAt(0))
    .join('')
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    loadDashboardData();
    setActiveAlerts(sensorAlertMonitor.getActiveAlerts());
    const unsubscribe = sensorAlertMonitor.subscribe((active) => {
      setActiveAlerts(active);
    });
    return () => unsubscribe();
  }, []);

  const loadDashboardData = async () => {
    setLoadState('loading');
    try {
      const [data, status] = await Promise.all([
        sensorService.getTelemetrySummaries(),
        sensorService.getFarmHealthStatus(),
      ]);
      setTelemetry(data);
      setHealthStatus(status);
      setLoadState('ready');
    } catch {
      // Never keep a "healthy" message on screen when readings could not be loaded.
      setHealthStatus({ status: 'critical', message: 'Live readings are unavailable.' });
      setLoadState('error');
    }
  };

  const getMetricIcon = (metric: MetricType) => {
    switch (metric) {
      case 'temperature':
        return <Ionicons name="thermometer-outline" size={24} color={colors.metrics.temperature} />;
      case 'humidity':
        return <Ionicons name="water-outline" size={24} color={colors.metrics.humidity} />;
      case 'soilMoisture':
        return <Ionicons name="leaf-outline" size={24} color={colors.metrics.soilMoisture} />;
      case 'ph':
        return <Ionicons name="flask-outline" size={24} color={colors.metrics.ph} />;
      case 'tds':
        return <Ionicons name="shield-checkmark-outline" size={24} color={colors.metrics.tds} />;
      case 'light':
        return <Ionicons name="sunny-outline" size={24} color={colors.metrics.light} />;
      default:
        return <Ionicons name="hardware-chip-outline" size={24} color={colors.primary} />;
    }
  };

  return (
    <ScreenContainer scroll={true} padding={true}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>{greetingForNow()}, {userName.split(' ')[0]}</Text>
          <TouchableOpacity
            style={styles.farmSelector}
            onPress={() => router.push('/farms')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Greenhouse 1, switch farm"
          >
            <Text style={styles.farmName}>Greenhouse 1</Text>
            <Ionicons name="chevron-down" size={18} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.systemStatus}>
            {loadState === 'ready' && activeAlerts.length > 0
              ? 'Some readings need your attention.'
              : healthStatus.message}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => router.push('/(tabs)/alerts')}
            accessibilityRole="button"
            accessibilityLabel={
              activeAlerts.length > 0 ? `Alerts, ${activeAlerts.length} active` : 'Alerts'
            }
          >
            <Ionicons name="notifications-outline" size={22} color={colors.textPrimary} />
            {activeAlerts.length > 0 && (
              <View style={styles.notificationBadge}>
                <Text style={styles.notificationBadgeText}>{activeAlerts.length}</Text>
              </View>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.avatarButton}
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="Open settings"
          >
            <Text style={styles.avatarInitials}>{initials}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Active Alerts Banner */}
      {activeAlerts.length > 0 && (
        <TouchableOpacity
          style={styles.activeAlertsBanner}
          onPress={() => router.push('/(tabs)/alerts')}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityHint="Opens the alerts list"
        >
          <View style={styles.alertBannerIcon}>
            <Ionicons name="alert-circle" size={22} color={colors.status.critical.primary} />
          </View>
          <View style={styles.alertBannerTextContainer}>
            <Text style={styles.alertBannerTitle}>
              {activeAlerts.length === 1 ? '1 active alert' : `${activeAlerts.length} active alerts`}
            </Text>
            <Text style={styles.alertBannerDesc} numberOfLines={1}>
              {activeAlerts[0].description}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.status.critical.primary} />
        </TouchableOpacity>
      )}

      {/* Hero: the one primary action on this screen */}
      <Card
        variant="hero"
        padding="none"
        style={styles.heroCard}
        onPress={() => router.push('/ai/camera')}
        accessibilityLabel="Scan a leaf"
        accessibilityHint="Opens the camera to check a leaf for disease"
      >
        <View style={styles.heroContent}>
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?w=400',
            }}
            style={styles.heroImage}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
          <View style={styles.heroTextContainer}>
            <Text style={styles.heroEyebrow}>AI plant health</Text>
            <Text style={styles.heroTitle}>Scan a leaf</Text>
            <Text style={styles.heroBody}>Check coriander and fenugreek for disease</Text>
          </View>
          <View style={styles.heroArrowButton}>
            <Ionicons name="camera-outline" size={20} color={colors.primary} />
          </View>
        </View>
      </Card>

      {loadState === 'error' && (
        <Card variant="outline" padding="medium" style={styles.errorCard}>
          <View style={styles.errorRow}>
            <Ionicons name="cloud-offline-outline" size={22} color={colors.status.critical.primary} />
            <View style={styles.summaryTextContainer}>
              <Text style={styles.summaryTitle}>Unable to load live readings</Text>
              <Text style={styles.summarySubtitle}>Check your connection and try again.</Text>
            </View>
          </View>
          <Button title="Try again" variant="outline" size="small" onPress={loadDashboardData} />
        </Card>
      )}

      <Text style={styles.sectionTitle}>Live readings</Text>

      {/* Sensor Grid (2 Columns) */}
      <View style={styles.sensorGrid}>
        {telemetry.map((item) => (
          <TouchableOpacity
            key={item.metric}
            style={styles.sensorCardWrapper}
            onPress={() => router.push(`/live-data/${item.metric}`)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${item.currentValue} ${item.unit}, ${item.statusLabel}`}
          >
            <Card variant="default" padding="medium" style={styles.sensorCard}>
              <View style={styles.sensorCardTop}>
                {getMetricIcon(item.metric)}
                <Badge status={item.status} label={item.statusLabel} size="small" />
              </View>

              <View style={styles.sensorValueContainer}>
                <Text style={styles.sensorValue}>
                  {item.currentValue}
                  <Text style={styles.sensorUnit}> {item.unit}</Text>
                </Text>
                <Text style={styles.sensorName}>{item.name}</Text>
              </View>
            </Card>
          </TouchableOpacity>
        ))}
      </View>

      {/* Bottom Status Card */}
      <TouchableOpacity
        onPress={() => router.push('/(tabs)/alerts')}
        activeOpacity={0.8}
        disabled={loadState !== 'ready'}
        accessibilityRole="button"
      >
        <Card variant="default" padding="medium" style={styles.summaryCard}>
          <View style={styles.summaryRow}>
            <View
              style={[
                styles.summaryIconCircle,
                activeAlerts.length > 0 && { backgroundColor: colors.status.critical.background },
              ]}
            >
              <Ionicons
                name={activeAlerts.length > 0 ? 'warning' : 'leaf'}
                size={24}
                color={
                  activeAlerts.length > 0
                    ? colors.status.critical.primary
                    : colors.leafGreen
                }
              />
            </View>
            <View style={styles.summaryTextContainer}>
              <Text style={styles.summaryTitle}>
                {loadState !== 'ready'
                  ? 'Parameter status unknown'
                  : activeAlerts.length === 1
                    ? '1 parameter outside range'
                    : activeAlerts.length > 1
                      ? `${activeAlerts.length} parameters outside range`
                      : 'All parameters in range'}
              </Text>
              <Text style={styles.summarySubtitle}>
                {loadState !== 'ready'
                  ? 'Waiting for live readings'
                  : activeAlerts.length > 0
                    ? 'Tap to view live alerts'
                    : 'No action needed'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
          </View>
        </Card>
      </TouchableOpacity>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  greeting: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
  },
  farmSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: 2,
  },
  farmName: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  systemStatus: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  notificationBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.status.critical.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notificationBadgeText: {
    color: colors.textInverse,
    fontSize: typography.fontSize.small,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  notificationDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.status.critical.primary,
  },
  activeAlertsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.status.critical.background,
    borderWidth: 1,
    borderColor: colors.status.critical.border,
    borderRadius: radii.card,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.sm,
  },
  alertBannerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBannerTextContainer: {
    flex: 1,
  },
  alertBannerTitle: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.bold,
    color: colors.status.critical.text,
  },
  alertBannerDesc: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    marginTop: 1,
  },
  avatarButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: colors.textInverse,
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.bold,
  },
  heroCard: {
    minHeight: 140,
    marginBottom: spacing.sectionGap,
  },
  heroContent: {
    flex: 1,
    minHeight: 140,
    justifyContent: 'center',
    padding: spacing.xl,
  },
  heroTextContainer: {
    maxWidth: '62%',
    gap: spacing.xs,
  },
  heroEyebrow: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semibold,
    color: colors.leafGreenLight,
  },
  heroTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textInverse,
    lineHeight: typography.fontSize.sectionTitle * typography.lineHeight.tight,
  },
  heroBody: {
    fontSize: typography.fontSize.label,
    color: colors.textInverse,
    lineHeight: typography.fontSize.label * typography.lineHeight.normal,
  },
  heroImage: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '42%',
    opacity: 0.85,
  },
  heroArrowButton: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: {
    marginBottom: spacing.lg,
    gap: spacing.md,
    borderColor: colors.status.critical.border,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: typography.fontSize.cardTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.md,
  },
  sensorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.cardGap,
    marginBottom: spacing.lg,
  },
  sensorCardWrapper: {
    flexGrow: 1,
    flexBasis: '40%',
  },
  sensorCard: {
    minHeight: 120,
    justifyContent: 'space-between',
  },
  sensorCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sensorValueContainer: {
    marginTop: spacing.xs,
  },
  sensorValue: {
    fontSize: typography.fontSize.metricValue,
    fontVariant: ['tabular-nums'],
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  sensorUnit: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.regular,
    color: colors.textSecondary,
  },
  sensorName: {
    fontSize: typography.fontSize.label,
    color: colors.textSecondary,
    marginTop: 2,
  },
  summaryCard: {
    marginBottom: spacing.xxl,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryTextContainer: {
    flex: 1,
    marginLeft: spacing.md,
  },
  summaryTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  summarySubtitle: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
  },
});
