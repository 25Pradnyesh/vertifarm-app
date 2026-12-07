import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ImageBackground,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { IconButton } from '../../components/ui/IconButton';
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
        return <Ionicons name="thermometer-outline" size={20} color={colors.metrics.temperature} />;
      case 'humidity':
        return <Ionicons name="water-outline" size={20} color={colors.metrics.humidity} />;
      case 'soilMoisture':
        return <Ionicons name="leaf-outline" size={20} color={colors.metrics.soilMoisture} />;
      case 'ph':
        return <Ionicons name="flask-outline" size={20} color={colors.metrics.ph} />;
      case 'tds':
        return <Ionicons name="shield-checkmark-outline" size={20} color={colors.metrics.tds} />;
      case 'light':
        return <Ionicons name="sunny-outline" size={20} color={colors.metrics.light} />;
      default:
        return <Ionicons name="hardware-chip-outline" size={20} color={colors.primary} />;
    }
  };

  const temperature = telemetry.find((item) => item.metric === 'temperature');
  const humidity = telemetry.find((item) => item.metric === 'humidity');
  const light = telemetry.find((item) => item.metric === 'light');

  return (
    <ScreenContainer scroll={true} padding={true} tabBarInset>
      {/* Photo hero: farm, greeting and headline reading (Agrotech reference) */}
      <ImageBackground
        source={{ uri: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?w=900' }}
        style={styles.hero}
        imageStyle={styles.heroImageBg}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
      >
        <View style={styles.heroScrim} />
        <View style={styles.heroTopRow}>
          <TouchableOpacity
            style={styles.farmSelector}
            onPress={() => router.push('/farms')}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Greenhouse 1, switch farm"
          >
            <Ionicons name="location" size={16} color={colors.textInverse} />
            <Text style={styles.farmName}>Greenhouse 1</Text>
            <Ionicons name="chevron-down" size={14} color={colors.textInverse} />
          </TouchableOpacity>

          <View style={styles.headerActions}>
            <View>
              <IconButton
                icon="notifications-outline"
                variant="glass"
                onPress={() => router.push('/(tabs)/alerts')}
                accessibilityLabel={
                  activeAlerts.length > 0 ? `Alerts, ${activeAlerts.length} active` : 'Alerts'
                }
              />
              {activeAlerts.length > 0 && (
                <View style={styles.notificationBadge} pointerEvents="none">
                  <Text style={styles.notificationBadgeText}>{activeAlerts.length}</Text>
                </View>
              )}
            </View>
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

        <View style={styles.heroBottom}>
          <Text style={styles.greeting}>
            {greetingForNow()}, {userName.split(' ')[0]}
          </Text>
          <View style={styles.heroReadingRow}>
            <Text style={styles.heroReading}>
              {temperature ? temperature.currentValue : '--'}
              <Text style={styles.heroReadingUnit}>{temperature ? temperature.unit : '°C'}</Text>
            </Text>
            <Text style={styles.systemStatus} numberOfLines={2}>
              {loadState === 'ready' && activeAlerts.length > 0
                ? 'Some readings need your attention.'
                : healthStatus.message}
            </Text>
          </View>
          <View style={styles.heroChips}>
            {humidity && (
              <View style={styles.heroChip}>
                <Ionicons name="water-outline" size={14} color={colors.textInverse} />
                <Text style={styles.heroChipText}>
                  {humidity.currentValue}
                  {humidity.unit}
                </Text>
              </View>
            )}
            {light && (
              <View style={styles.heroChip}>
                <Ionicons name="sunny-outline" size={14} color={colors.textInverse} />
                <Text style={styles.heroChipText}>
                  {light.currentValue} {light.unit}
                </Text>
              </View>
            )}
          </View>
        </View>
      </ImageBackground>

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
            <Ionicons name="alert" size={20} color={colors.status.critical.primary} />
          </View>
          <View style={styles.alertBannerTextContainer}>
            <Text style={styles.alertBannerTitle}>
              {activeAlerts.length === 1 ? '1 active alert' : `${activeAlerts.length} active alerts`}
            </Text>
            <Text style={styles.alertBannerDesc} numberOfLines={1}>
              {activeAlerts[0].description}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      )}

      {/* The one primary action on this screen */}
      <Card
        variant="default"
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
            <Ionicons name="scan" size={20} color={colors.onLime} />
          </View>
        </View>
      </Card>

      {loadState === 'error' && (
        <Card variant="default" padding="medium" style={styles.errorCard}>
          <View style={styles.errorRow}>
            <View style={[styles.summaryIconCircle, styles.errorIconCircle]}>
              <Ionicons name="cloud-offline-outline" size={20} color={colors.status.critical.primary} />
            </View>
            <View style={styles.summaryTextContainer}>
              <Text style={styles.summaryTitle}>Unable to load live readings</Text>
              <Text style={styles.summarySubtitle}>Check your connection and try again.</Text>
            </View>
          </View>
          <Button title="Try again" variant="secondary" size="small" onPress={loadDashboardData} />
        </Card>
      )}

      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Live readings</Text>
        <TouchableOpacity
          onPress={() => router.push('/(tabs)/analytics')}
          accessibilityRole="button"
          accessibilityLabel="See all readings in analytics"
        >
          <Text style={styles.sectionLink}>See trends</Text>
        </TouchableOpacity>
      </View>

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
                <View
                  style={[styles.metricIconDisc, { backgroundColor: colors.metricsSurface[item.metric] }]}
                >
                  {getMetricIcon(item.metric)}
                </View>
                <Ionicons name="arrow-forward" size={16} color={colors.textMuted} />
              </View>

              <View style={styles.sensorValueContainer}>
                <Text style={styles.sensorName}>{item.name}</Text>
                <Text style={styles.sensorValue}>
                  {item.currentValue}
                  <Text style={styles.sensorUnit}> {item.unit}</Text>
                </Text>
                <Badge status={item.status} label={item.statusLabel} size="small" />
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
                size={22}
                color={
                  activeAlerts.length > 0
                    ? colors.status.critical.primary
                    : colors.primary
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
  hero: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
    minHeight: 300,
    borderRadius: radii.sheet,
    overflow: 'hidden',
    padding: spacing.lg,
    justifyContent: 'space-between',
    backgroundColor: colors.primary,
  },
  heroImageBg: {
    borderRadius: radii.sheet,
  },
  heroScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.scrimLight,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  farmSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    height: spacing.iconButton,
    paddingHorizontal: spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  farmName: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textInverse,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  notificationBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  notificationBadgeText: {
    color: colors.onLime,
    fontSize: typography.fontSize.small,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
  },
  avatarButton: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: colors.onLime,
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.bold,
  },
  heroBottom: {
    gap: spacing.sm,
  },
  greeting: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.medium,
    color: colors.textInverse,
  },
  heroReadingRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.lg,
  },
  heroReading: {
    fontSize: typography.fontSize.display + 16,
    lineHeight: typography.fontSize.display + 20,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: typography.letterSpacing.display * 2,
    color: colors.textInverse,
    fontVariant: ['tabular-nums'],
  },
  heroReadingUnit: {
    fontSize: typography.fontSize.sectionTitle + 5,
    fontWeight: typography.fontWeight.medium,
  },
  systemStatus: {
    flex: 1,
    maxWidth: 150,
    textAlign: 'right',
    fontSize: typography.fontSize.caption,
    lineHeight: typography.fontSize.caption * typography.lineHeight.normal,
    color: colors.textInverse,
    marginBottom: spacing.sm,
  },
  heroChips: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  heroChipText: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textInverse,
    fontVariant: ['tabular-nums'],
  },
  activeAlertsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.md,
    paddingRight: spacing.lg,
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  alertBannerIcon: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    backgroundColor: colors.status.critical.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBannerTextContainer: {
    flex: 1,
  },
  alertBannerTitle: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semibold,
    color: colors.status.critical.text,
  },
  alertBannerDesc: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  heroCard: {
    marginBottom: spacing.sectionGap,
  },
  heroContent: {
    minHeight: 132,
    justifyContent: 'center',
    padding: spacing.xl,
    paddingLeft: 132 + spacing.lg,
  },
  heroTextContainer: {
    gap: spacing.xs,
    paddingRight: spacing.huge,
  },
  heroEyebrow: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: typography.letterSpacing.wide,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  heroTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
    lineHeight: typography.fontSize.sectionTitle * typography.lineHeight.tight,
  },
  heroBody: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    lineHeight: typography.fontSize.caption * typography.lineHeight.normal,
  },
  heroImage: {
    position: 'absolute',
    left: spacing.sm,
    top: spacing.sm,
    bottom: spacing.sm,
    width: 132,
    borderRadius: radii.xxl,
  },
  heroArrowButton: {
    position: 'absolute',
    right: spacing.lg,
    top: spacing.lg,
    width: spacing.iconButton - 4,
    height: spacing.iconButton - 4,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: {
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  errorIconCircle: {
    backgroundColor: colors.status.critical.background,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  sectionLink: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primaryLight,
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
    minHeight: 150,
    justifyContent: 'space-between',
  },
  sensorCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metricIconDisc: {
    width: 40,
    height: 40,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sensorValueContainer: {
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  sensorValue: {
    fontSize: typography.fontSize.metricValue,
    fontVariant: ['tabular-nums'],
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.tight,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  sensorUnit: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.medium,
    letterSpacing: typography.letterSpacing.normal,
    color: colors.textSecondary,
  },
  sensorName: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.medium,
    color: colors.textSecondary,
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
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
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
    marginTop: 2,
  },
});
