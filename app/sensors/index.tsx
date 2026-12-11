import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { IconButton } from '../../components/ui/IconButton';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { sensorService } from '../../services/sensorService';
import { SensorDevice, StatusLevel } from '../../types';

const DEVICE_STATUS: Record<SensorDevice['status'], { level: StatusLevel; label: string }> = {
  active: { level: 'healthy', label: 'Active' },
  warning: { level: 'warning', label: 'Check' },
  offline: { level: 'offline', label: 'Offline' },
};

export default function SensorStatusScreen() {
  const router = useRouter();
  const [sensors, setSensors] = useState<SensorDevice[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const loadSensors = () => {
    setLoadState('loading');
    sensorService
      .getSensorDevices()
      .then((devices) => {
        setSensors(devices);
        setUpdatedAt(new Date());
        setLoadState('ready');
      })
      .catch(() => setLoadState('error'));
  };

  useEffect(loadSensors, []);

  const offlineCount = sensors.filter((s) => s.status === 'offline').length;
  const warningCount = sensors.filter((s) => s.status === 'warning').length;
  const banner =
    loadState === 'loading'
      ? { icon: 'sync-outline' as const, tone: colors.status.info, title: 'Checking sensors…' }
      : loadState === 'error'
        ? { icon: 'cloud-offline-outline' as const, tone: colors.status.critical, title: 'Unable to load sensors' }
        : offlineCount > 0
          ? { icon: 'alert-circle' as const, tone: colors.status.critical, title: `${offlineCount} of ${sensors.length} sensors offline` }
          : warningCount > 0
            ? { icon: 'warning' as const, tone: colors.status.warning, title: `${warningCount} of ${sensors.length} sensors need a check` }
            : { icon: 'checkmark-circle' as const, tone: colors.status.healthy, title: 'All sensors reporting' };

  const getSensorIcon = (metric: string) => {
    switch (metric) {
      case 'temperature':
        return <Ionicons name="thermometer-outline" size={spacing.iconSizeSmall} color={colors.metrics.temperature} />;
      case 'soilMoisture':
        return <Ionicons name="water-outline" size={spacing.iconSizeSmall} color={colors.metrics.humidity} />;
      case 'ph':
        return <Ionicons name="flask-outline" size={spacing.iconSizeSmall} color={colors.metrics.ph} />;
      case 'tds':
        return <Ionicons name="speedometer-outline" size={spacing.iconSizeSmall} color={colors.metrics.tds} />;
      case 'light':
        return <Ionicons name="sunny-outline" size={spacing.iconSizeSmall} color={colors.metrics.light} />;
      case 'camera':
        return <Ionicons name="camera-outline" size={spacing.iconSizeSmall} color={colors.primary} />;
      default:
        return <Ionicons name="hardware-chip-outline" size={spacing.iconSizeSmall} color={colors.primary} />;
    }
  };

  const getSensorIconBg = (metric: string) => {
    switch (metric) {
      case 'temperature':
        return colors.metricsSurface.temperature;
      case 'soilMoisture':
        return colors.metricsSurface.soilMoisture;
      case 'ph':
        return colors.metricsSurface.ph;
      case 'tds':
        return colors.metricsSurface.tds;
      case 'light':
        return colors.metricsSurface.light;
      case 'camera':
        return colors.primaryMuted;
      default:
        return colors.backgroundSecondary;
    }
  };

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader
        title="Sensor Status"
        onBack={() => goBack('/more')}
        right={
          <View style={styles.headerActions}>
            <IconButton
              icon="add"
              onPress={() => router.push('/sensors/add')}
              accessibilityLabel="Add sensor"
              variant="lime"
            />
            <IconButton
              icon="scan-outline"
              onPress={() => router.push('/ai/camera')}
              accessibilityLabel="Scan a leaf"
              variant="light"
            />
          </View>
        }
      />

      {/* Top Health Status Banner */}
      <Card variant="default" padding="medium" style={styles.statusBannerCard}>
        <View style={styles.statusBanner} accessibilityRole="summary">
          <View style={[styles.bannerIconDisc, { backgroundColor: banner.tone.background }]}>
            <Ionicons name={banner.icon} size={spacing.iconSize} color={banner.tone.primary} />
          </View>
          <View style={styles.bannerTextContainer}>
            <Text style={[styles.bannerTitle, { color: banner.tone.text }]}>{banner.title}</Text>
            {loadState === 'error' ? (
              <TouchableOpacity onPress={loadSensors} accessibilityRole="button">
                <Text style={styles.retryText}>Try again</Text>
              </TouchableOpacity>
            ) : (
              updatedAt && (
                <Text style={styles.bannerSubtitle}>
                  Updated {updatedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </Text>
              )
            )}
          </View>
        </View>
      </Card>

      <Text style={styles.eyebrow}>Connected Devices</Text>

      {/* Sensor List */}
      <View style={styles.sensorList}>
        {sensors.map((sensor) => (
          <Card key={sensor.id} variant="default" padding="medium">
            <View style={styles.sensorRow}>
              <View
                style={[
                  styles.sensorIconDisc,
                  { backgroundColor: getSensorIconBg(sensor.metric) },
                ]}
              >
                {getSensorIcon(sensor.metric)}
              </View>

              <View style={styles.sensorInfo}>
                <Text style={styles.sensorName} numberOfLines={1}>{sensor.name}</Text>
                <Text style={styles.sensorType} numberOfLines={1}>{sensor.type}</Text>
              </View>

              <Badge
                status={DEVICE_STATUS[sensor.status].level}
                label={DEVICE_STATUS[sensor.status].label}
                variant="subtle"
              />
            </View>
          </Card>
        ))}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  statusBannerCard: {
    marginTop: spacing.xs,
    marginBottom: spacing.sectionGap,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  bannerIconDisc: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerTextContainer: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semibold,
  },
  bannerSubtitle: {
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
    marginTop: spacing.xs / 2,
  },
  retryText: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
    textDecorationLine: 'underline',
    marginTop: spacing.xs / 2,
  },
  eyebrow: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textMuted,
    letterSpacing: typography.letterSpacing.wide,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  sensorList: {
    gap: spacing.listItemGap,
    paddingBottom: spacing.xxl,
  },
  sensorRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sensorIconDisc: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  sensorInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  sensorName: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.xs / 2,
  },
  sensorType: {
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
  },
});
