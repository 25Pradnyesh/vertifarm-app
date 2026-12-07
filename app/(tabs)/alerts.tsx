import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useRouter, Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { IconButton } from '../../components/ui/IconButton';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { alertService } from '../../services/alertService';
import { sensorAlertMonitor } from '../../services/sensorAlertMonitor';
import { AlertItem } from '../../types';

export default function AlertsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<'all' | 'critical' | 'warning' | 'info'>('all');
  const [alerts, setAlerts] = useState<AlertItem[]>([]);

  useEffect(() => {
    loadAlerts();
    const unsubscribe = sensorAlertMonitor.subscribe(() => {
      loadAlerts();
    });
    return () => unsubscribe();
  }, [filter]);

  const loadAlerts = async () => {
    const data = await alertService.getAlertsBySeverity(filter);
    setAlerts(data);
  };

  const getAlertIcon = (alert: AlertItem) => {
    if (alert.severity === 'critical') {
      return <Ionicons name="warning" size={spacing.iconSizeSmall} color={colors.status.critical.primary} />;
    }
    if (alert.severity === 'warning') {
      return <Ionicons name="warning-outline" size={spacing.iconSizeSmall} color={colors.status.warning.primary} />;
    }
    return <Ionicons name="checkmark-circle" size={spacing.iconSizeSmall} color={colors.status.healthy.primary} />;
  };

  const getAlertIconBg = (alert: AlertItem) => {
    if (alert.severity === 'critical') {
      return colors.status.critical.background;
    }
    if (alert.severity === 'warning') {
      return colors.status.warning.background;
    }
    return colors.status.healthy.background;
  };

  return (
    <ScreenContainer scroll={true} padding={true} tabBarInset>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">Alerts</Text>
        <IconButton
          icon="archive-outline"
          onPress={() => router.push('/history')}
          accessibilityLabel="Alert history"
          variant="light"
        />
      </View>

      {/* Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
        style={styles.filterScroll}
      >
        {(['all', 'critical', 'warning', 'info'] as const).map((type) => {
          const isActive = filter === type;
          const label = type.charAt(0).toUpperCase() + type.slice(1);
          return (
            <TouchableOpacity
              key={type}
              style={[styles.filterChip, isActive && styles.filterChipActive]}
              onPress={() => setFilter(type)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
            >
              {isActive && <Ionicons name="checkmark" size={14} color={colors.textInverse} />}
              <Text
                style={[
                  styles.filterChipText,
                  isActive && styles.filterChipTextActive,
                ]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Alerts List */}
      <View style={styles.alertsList}>
        {alerts.map((item) => (
          <Card
            key={item.id}
            variant="default"
            padding="medium"
            onPress={() => router.push(`/alerts/${item.id}` as Href)}
            accessibilityLabel={item.title}
            style={[styles.alertCard, item.isResolved && styles.alertCardResolved]}
          >
            <View style={styles.alertRow}>
              <View
                style={[
                  styles.iconDisc,
                  { backgroundColor: getAlertIconBg(item) },
                ]}
              >
                {getAlertIcon(item)}
              </View>

              <View style={styles.alertContent}>
                <View style={styles.titleRow}>
                  <Text style={styles.alertTitle} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.timestamp}>{item.timestamp}</Text>
                </View>

                <Text style={styles.alertDescription} numberOfLines={1}>
                  {item.description}
                </Text>

                <View style={styles.metaRow}>
                  <Badge
                    status={item.severity}
                    label={item.severity.toUpperCase()}
                    size="small"
                    variant="subtle"
                  />
                  {item.isResolved ? (
                    <Badge status="healthy" label="RESOLVED" size="small" variant="subtle" />
                  ) : (
                    <Badge status="warning" label="ACTIVE" size="small" variant="subtle" />
                  )}
                  <Text style={styles.metricValMeta}>
                    {item.currentValue} (Limit: {item.thresholdValue})
                  </Text>
                </View>
              </View>

              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
                style={styles.chevron}
              />
            </View>
          </Card>
        ))}

        {alerts.length === 0 && (
          <Card variant="default" padding="large" style={styles.emptyCard}>
            <View style={styles.emptyContainer}>
              <View style={styles.emptyIconDisc}>
                <Ionicons name="checkmark-done-circle-outline" size={spacing.iconSizeLarge} color={colors.primary} />
              </View>
              <Text style={styles.emptyTitle}>No Alerts</Text>
              <Text style={styles.emptySubtitle}>
                All parameters in this category are operating within threshold.
              </Text>
            </View>
          </Card>
        )}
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
  title: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.tight,
    color: colors.textPrimary,
  },
  filterScroll: {
    marginBottom: spacing.lg,
    flexGrow: 0,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  filterChip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.chip,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.medium,
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.textInverse,
    fontWeight: typography.fontWeight.semibold,
  },
  alertsList: {
    gap: spacing.listItemGap,
  },
  alertCard: {
    borderRadius: radii.card,
  },
  alertCardResolved: {
    opacity: 0.7,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  iconDisc: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  alertContent: {
    flex: 1,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  alertTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    flex: 1,
    marginRight: spacing.sm,
  },
  timestamp: {
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
  },
  alertDescription: {
    fontSize: typography.fontSize.label,
    color: colors.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.sm,
    flexWrap: 'wrap',
  },
  metricValMeta: {
    fontSize: typography.fontSize.small,
    color: colors.textMuted,
    marginLeft: spacing.xs,
  },
  chevron: {
    marginLeft: spacing.sm,
  },
  emptyCard: {
    marginTop: spacing.sm,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  emptyIconDisc: {
    width: spacing.massive + spacing.lg,
    height: spacing.massive + spacing.lg,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: typography.fontSize.body * typography.lineHeight.normal,
    paddingHorizontal: spacing.md,
  },
});
