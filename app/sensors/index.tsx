import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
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
        return <Ionicons name="thermometer-outline" size={20} color={colors.metrics.temperature} />;
      case 'soilMoisture':
        return <Ionicons name="water-outline" size={20} color={colors.metrics.humidity} />;
      case 'ph':
        return <Ionicons name="flask-outline" size={20} color={colors.metrics.ph} />;
      case 'tds':
        return <Ionicons name="speedometer-outline" size={20} color={colors.metrics.tds} />;
      case 'light':
        return <Ionicons name="sunny-outline" size={20} color={colors.metrics.light} />;
      case 'camera':
        return <Ionicons name="camera-outline" size={20} color={colors.primary} />;
      default:
        return <Ionicons name="hardware-chip-outline" size={20} color={colors.primary} />;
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
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => router.back()}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.title}>Sensor Status</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.actionIcon}
            onPress={() => router.push('/sensors/add')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Add sensor"
          >
            <Ionicons name="add-circle-outline" size={24} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.actionIcon}
            onPress={() => router.push('/ai/camera')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="Scan a leaf"
          >
            <Ionicons name="scan-outline" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Top Health Status Banner */}
      <View
        style={[styles.statusBanner, { backgroundColor: banner.tone.background, borderColor: banner.tone.border }]}
        accessibilityRole="summary"
      >
        <Ionicons name={banner.icon} size={28} color={banner.tone.primary} />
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

      {/* Sensor List */}
      <View style={styles.sensorList}>
        {sensors.map((sensor) => (
          <Card key={sensor.id} variant="default" padding="medium" style={styles.sensorCard}>
            <View style={styles.sensorRow}>
              <View
                style={[
                  styles.sensorIconContainer,
                  { backgroundColor: getSensorIconBg(sensor.metric) },
                ]}
              >
                {getSensorIcon(sensor.metric)}
              </View>

              <View style={styles.sensorInfo}>
                <Text style={styles.sensorName}>{sensor.name}</Text>
                <Text style={styles.sensorType}>{sensor.type}</Text>
              </View>

              <Badge
                status={DEVICE_STATUS[sensor.status].level}
                label={DEVICE_STATUS[sensor.status].label}
                variant="subtle"
                style={styles.activeBadge}
              />
            </View>
          </Card>
        ))}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  backButton: {
    padding: spacing.xs,
  },
  title: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  actionIcon: {
    padding: spacing.xs,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.card,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  bannerTextContainer: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.bold,
  },
  bannerSubtitle: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  retryText: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
    textDecorationLine: 'underline',
    marginTop: 2,
  },
  sensorList: {
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  sensorCard: {
    borderRadius: radii.card,
  },
  sensorRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sensorIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  sensorInfo: {
    flex: 1,
  },
  sensorName: {
    fontSize: 15,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  sensorType: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  activeBadge: {
    paddingHorizontal: spacing.md,
  },
});
