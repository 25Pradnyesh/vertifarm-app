import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { IconButton } from '../components/ui/IconButton';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';
import { spacing } from '../constants/spacing';
import { radii } from '../constants/radii';
import { aiService } from '../services/aiService';
import { AIScan } from '../types';

const DAYS = [
  { day: 19, active: false },
  { day: 20, active: false },
  { day: 21, active: false },
  { day: 22, active: false },
  { day: 23, active: false },
  { day: 24, active: false },
  { day: 25, active: true },
];

const TIMELINE_EVENTS = [
  {
    id: 'h-1',
    time: '10:28 AM',
    title: 'Soil Moisture is Low',
    type: 'critical' as const,
    icon: 'warning' as const,
    iconColor: colors.status.critical.primary,
  },
  {
    id: 'h-2',
    time: '10:15 AM',
    title: 'pH Level is Slightly High',
    type: 'warning' as const,
    icon: 'warning-outline' as const,
    iconColor: colors.status.warning.primary,
  },
  {
    id: 'h-3',
    time: '09:55 AM',
    title: 'All parameters normal',
    type: 'info' as const,
    icon: 'checkmark-circle' as const,
    iconColor: colors.status.healthy.primary,
  },
  {
    id: 'h-4',
    time: '09:30 AM',
    title: 'Temperature is High',
    type: 'warning' as const,
    icon: 'warning-outline' as const,
    iconColor: colors.status.warning.primary,
  },
  {
    id: 'h-5',
    time: '09:10 AM',
    title: 'TDS Level Normal',
    type: 'info' as const,
    icon: 'water' as const,
    iconColor: colors.status.info.primary,
  },
];

export default function HistoryScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'alerts' | 'scans'>('alerts');
  const [selectedDay, setSelectedDay] = useState(25);
  const [scans, setScans] = useState<AIScan[]>([]);

  useEffect(() => {
    aiService.getRecentScans().then(setScans);
  }, []);

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader
        title="History"
        onBack={() => goBack('/more')}
        right={(
          <IconButton
            icon="sync-outline"
            accessibilityLabel="Sync telemetry"
            onPress={() => Alert.alert('Sync Telemetry', 'Historical records refreshed.')}
          />
        )}
      />

      {/* Tab Switcher (Alerts / Scans) */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'alerts' && styles.tabButtonActive]}
          onPress={() => setActiveTab('alerts')}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ selected: activeTab === 'alerts' }}
        >
          <Text style={[styles.tabButtonText, activeTab === 'alerts' && styles.tabButtonTextActive]}>
            Alerts
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabButton, activeTab === 'scans' && styles.tabButtonActive]}
          onPress={() => setActiveTab('scans')}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ selected: activeTab === 'scans' }}
        >
          <Text style={[styles.tabButtonText, activeTab === 'scans' && styles.tabButtonTextActive]}>
            Scans
          </Text>
        </TouchableOpacity>
      </View>

      <Text accessibilityRole="header" style={styles.monthText}>May 2025 &gt;</Text>

      {/* Horizontal Day Selector */}
      <View style={styles.daysRow}>
        {DAYS.map((item) => {
          const isSelected = selectedDay === item.day;
          return (
            <TouchableOpacity
              key={`day-${item.day}`}
              style={[styles.dayItem, isSelected && styles.dayItemActive]}
              onPress={() => setSelectedDay(item.day)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
            >
              <Text style={[styles.dayText, isSelected && styles.dayTextActive]}>
                {item.day}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Timeline Items List */}
      {activeTab === 'alerts' ? (
        <Card padding="none" style={styles.timelineList}>
          {TIMELINE_EVENTS.map((event, index) => (
            <React.Fragment key={event.id}>
              {index > 0 && <View style={styles.timelineDivider} />}
              <View style={styles.timelineRow}>
                <View
                  style={[
                    styles.iconWrapper,
                    { backgroundColor: colors.status[event.type].background },
                  ]}
                >
                  <Ionicons name={event.icon} size={spacing.iconSizeSmall} color={event.iconColor} />
                </View>

                <View style={styles.rowTextGroup}>
                  <Text style={styles.eventTitle}>{event.title}</Text>
                  <Text style={styles.rowMetadata}>{event.time}</Text>
                </View>

                <Badge
                  status={event.type}
                  label={event.type.charAt(0).toUpperCase() + event.type.slice(1)}
                  variant="subtle"
                />
              </View>
            </React.Fragment>
          ))}
        </Card>
      ) : (
        <View style={styles.scansList}>
          {scans.map((scan) => (
            <TouchableOpacity
              key={scan.id}
              onPress={() => router.push({ pathname: '/ai/result', params: { id: scan.id } })}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <Card>
                <View style={styles.scanRow}>
                  {scan.imageUrl ? (
                    <Image source={{ uri: scan.imageUrl }} style={styles.scanThumb} />
                  ) : (
                    <View style={[styles.scanThumb, styles.thumbPlaceholder]}>
                      <Ionicons name="leaf-outline" size={spacing.iconSizeSmall} color={colors.primary} />
                    </View>
                  )}
                  <View style={styles.rowTextGroup}>
                    <Text style={styles.eventTitle}>{scan.diseaseName}</Text>
                    <Text style={styles.rowMetadata}>{scan.plantType} • {scan.timestamp}</Text>
                  </View>
                  <Badge
                    status={scan.isHealthy ? 'healthy' : 'warning'}
                    label={`${scan.confidence}%`}
                    variant="subtle"
                  />
                </View>
              </Card>
            </TouchableOpacity>
          ))}
        </View>
      )}

      <Button
        title="View Full History"
        variant="primary"
        fullWidth
        style={styles.fullHistoryButton}
        onPress={() => Alert.alert('History Archive', 'Full 30-day historical log exported to telemetry storage.')}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  tabRow: {
    flexDirection: 'row',
    backgroundColor: colors.backgroundSecondary,
    borderRadius: radii.pill,
    padding: spacing.xs,
    marginBottom: spacing.sectionGap,
  },
  tabButton: {
    flex: 1,
    minHeight: spacing.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  tabButtonActive: {
    backgroundColor: colors.lime,
  },
  tabButtonText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.medium,
    color: colors.textMuted,
  },
  tabButtonTextActive: {
    color: colors.onLime,
    fontWeight: typography.fontWeight.semibold,
  },
  monthText: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
    marginBottom: spacing.md,
  },
  daysRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xl,
  },
  dayItem: {
    flex: 1,
    minHeight: spacing.iconButton,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  dayItemActive: {
    backgroundColor: colors.lime,
  },
  dayText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.semibold,
    fontVariant: ['tabular-nums'],
    color: colors.textSecondary,
  },
  dayTextActive: {
    color: colors.onLime,
  },
  timelineList: {
    marginBottom: spacing.xl,
  },
  scansList: {
    gap: spacing.listItemGap,
    marginBottom: spacing.xl,
  },
  timelineDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
    marginHorizontal: spacing.cardPadding,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.cardPadding,
    paddingVertical: spacing.md,
  },
  rowMetadata: {
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
  },
  iconWrapper: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventTitle: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
  },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.limeSoft,
  },
  scanThumb: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.md,
    backgroundColor: colors.backgroundSecondary,
  },
  rowTextGroup: {
    flex: 1,
    gap: spacing.xs,
  },
  fullHistoryButton: {
    marginBottom: spacing.xxl,
  },
});
