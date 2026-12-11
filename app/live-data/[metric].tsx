import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { goBack } from '../../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { IconButton } from '../../components/ui/IconButton';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { SingleMetricChart } from '../../components/charts/SingleMetricChart';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { sensorService } from '../../services/sensorService';
import { TelemetrySummary, MetricType } from '../../types';

const ALL_METRICS: { key: MetricType; label: string }[] = [
  { key: 'temperature', label: 'Temperature' },
  { key: 'humidity', label: 'Humidity' },
  { key: 'soilMoisture', label: 'Soil Moisture' },
  { key: 'ph', label: 'Soil pH' },
  { key: 'tds', label: 'TDS' },
  { key: 'light', label: 'Light' },
];

const TIME_RANGES = ['30m', '1H', '6H', '24H', '7D'];

export default function LiveDataScreen() {
  const { width } = useWindowDimensions();
  const { metric } = useLocalSearchParams<{ metric: MetricType }>();
  const router = useRouter();

  const [activeMetric, setActiveMetric] = useState<MetricType>(metric || 'temperature');
  const [data, setData] = useState<TelemetrySummary | null>(null);
  const [activeRange, setActiveRange] = useState('1H');
  const [showMetricPicker, setShowMetricPicker] = useState(false);

  useEffect(() => {
    if (metric) {
      setActiveMetric(metric);
    }
  }, [metric]);

  useEffect(() => {
    sensorService.getTelemetryByMetric(activeMetric).then(setData);
  }, [activeMetric]);

  const getMetricAccentColor = (m: MetricType) => {
    switch (m) {
      case 'temperature':
        return colors.primary;
      case 'humidity':
        return colors.metrics.humidity;
      case 'soilMoisture':
        return colors.metrics.soilMoisture;
      case 'ph':
        return colors.metrics.ph;
      case 'tds':
        return colors.metrics.tds;
      case 'light':
        return colors.metrics.light;
      default:
        return colors.leafGreen;
    }
  };

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader
        title="Live Data"
        onBack={() => goBack('/')}
        right={(
          <IconButton
            icon="sparkles-outline"
            accessibilityLabel="Open analytics"
            onPress={() => router.push('/(tabs)/analytics')}
          />
        )}
      />

      <View style={styles.dropdownWrapper}>
        <TouchableOpacity
          style={styles.dropdownButton}
          onPress={() => setShowMetricPicker(!showMetricPicker)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ expanded: showMetricPicker }}
        >
          <Text style={styles.dropdownText}>{data?.name || 'Temperature'}</Text>
          <Ionicons
            name={showMetricPicker ? 'chevron-up' : 'chevron-down'}
            size={spacing.iconSizeSmall}
            color={colors.textMuted}
          />
        </TouchableOpacity>

        {showMetricPicker && (
          <Card variant="elevated" padding="small" style={styles.dropdownMenu}>
            {ALL_METRICS.map((item, index) => (
              <React.Fragment key={item.key}>
                {index > 0 && <View style={styles.divider} />}
                <TouchableOpacity
                  style={[
                    styles.dropdownItem,
                    activeMetric === item.key && styles.dropdownItemActive,
                  ]}
                  onPress={() => {
                    setActiveMetric(item.key);
                    setShowMetricPicker(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: activeMetric === item.key }}
                >
                  <Text
                    style={[
                      styles.dropdownItemText,
                      activeMetric === item.key && styles.dropdownItemTextActive,
                    ]}
                  >
                    {item.label}
                  </Text>
                  {activeMetric === item.key && (
                    <Ionicons name="checkmark" size={spacing.lg} color={colors.primary} />
                  )}
                </TouchableOpacity>
              </React.Fragment>
            ))}
          </Card>
        )}
      </View>

      <View style={styles.valueRow}>
        <View style={styles.valueSummary}>
          <View style={styles.valueGroup}>
            <Text style={styles.largeValue}>
              {data?.currentValue !== undefined ? data.currentValue : '--'}
              <Text style={styles.unitText}> {data?.unit || ''}</Text>
            </Text>
            {data && (
              <Badge
                status={data.status}
                label={data.statusLabel}
                variant="subtle"
                style={styles.valueBadge}
              />
            )}
          </View>
          <Text style={styles.valueCaption}>Latest reading</Text>
        </View>

        <TouchableOpacity style={styles.moreOptionsButton}>
          <Ionicons name="ellipsis-horizontal" size={spacing.iconSizeSmall} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <Card style={styles.chartCard}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>Trend</Text>
        <View style={styles.timeRangeContainer}>
          {TIME_RANGES.map((range) => {
            const isActive = activeRange === range;
            return (
              <TouchableOpacity
                key={range}
                style={[styles.rangePill, isActive && styles.rangePillActive]}
                onPress={() => setActiveRange(range)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
              >
                <Text style={[styles.rangeText, isActive && styles.rangeTextActive]}>
                  {range}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <SingleMetricChart
          data={data?.trend || []}
          timestamps={data?.timestamps || []}
          color={getMetricAccentColor(activeMetric)}
          height={200}
          width={width - 2 * (spacing.screenPadding + spacing.cardPadding)}
          unit={data?.unit}
        />
      </Card>

      <View style={styles.statsRow}>
        <Card padding="none" style={styles.statCard}>
          <Text style={styles.statLabel}>Min</Text>
          <Text style={styles.statValue}>
            {data?.min ?? '--'}
            <Text style={styles.statUnit}> {data?.unit || ''}</Text>
          </Text>
        </Card>

        <Card padding="none" style={styles.statCard}>
          <Text style={styles.statLabel}>Max</Text>
          <Text style={styles.statValue}>
            {data?.max ?? '--'}
            <Text style={styles.statUnit}> {data?.unit || ''}</Text>
          </Text>
        </Card>

        <Card padding="none" style={styles.statCard}>
          <Text style={styles.statLabel}>Avg</Text>
          <Text style={styles.statValue}>
            {data?.avg ?? '--'}
            <Text style={styles.statUnit}> {data?.unit || ''}</Text>
          </Text>
        </Card>
      </View>

      <Card style={styles.optimalCard}>
        <View style={styles.optimalIconCircle}>
          <Ionicons name="leaf" size={spacing.iconSizeSmall} color={colors.primary} />
        </View>
        <View style={styles.optimalTextGroup}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Optimal Range: {data?.optimalMin ?? 20}{data?.unit || '°C'} – {data?.optimalMax ?? 30}{data?.unit || '°C'}
          </Text>
          <Text style={styles.optimalSubtitle}>
            {data?.optimalText || 'For healthy growth'}
          </Text>
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  dropdownWrapper: {
    zIndex: 10,
    marginBottom: spacing.md,
  },
  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: spacing.iconButton,
    borderRadius: radii.pill,
    alignSelf: 'flex-start',
    gap: spacing.sm,
  },
  dropdownText: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
  },
  dropdownMenu: {
    position: 'absolute',
    top: '100%',
    left: 0,
    marginTop: spacing.xs,
    minWidth: spacing.iconButton * 4,
    maxWidth: '100%',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: spacing.iconButton,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
    borderRadius: radii.pill,
  },
  dropdownItemActive: {
    backgroundColor: colors.limeSoft,
  },
  dropdownItemText: {
    fontSize: typography.fontSize.body,
    color: colors.textPrimary,
    fontWeight: typography.fontWeight.medium,
  },
  dropdownItemTextActive: {
    color: colors.primary,
    fontWeight: typography.fontWeight.semibold,
  },
  valueRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xl,
    gap: spacing.sm,
  },
  valueSummary: {
    flex: 1,
    gap: spacing.xs,
  },
  valueGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
  },
  largeValue: {
    fontSize: typography.fontSize.display,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
    letterSpacing: typography.letterSpacing.display,
    color: colors.primary,
  },
  unitText: {
    fontSize: typography.fontSize.metricValue,
    fontWeight: typography.fontWeight.medium,
    color: colors.textMuted,
  },
  valueCaption: {
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
  },
  valueBadge: {
    alignSelf: 'center',
  },
  moreOptionsButton: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.iconButton,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chartCard: {
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  timeRangeContainer: {
    flexDirection: 'row',
    backgroundColor: colors.backgroundSecondary,
    borderRadius: radii.pill,
    padding: spacing.xs,
  },
  rangePill: {
    flex: 1,
    minHeight: spacing.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  rangePillActive: {
    backgroundColor: colors.lime,
  },
  rangeText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.medium,
    color: colors.textMuted,
  },
  rangeTextActive: {
    color: colors.onLime,
    fontWeight: typography.fontWeight.semibold,
  },
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  statCard: {
    flex: 1,
    gap: spacing.xs,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  statValue: {
    fontSize: typography.fontSize.cardTitle,
    fontWeight: typography.fontWeight.semibold,
    fontVariant: ['tabular-nums'],
    color: colors.primary,
  },
  statUnit: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.regular,
    color: colors.textMuted,
  },
  statLabel: {
    fontSize: typography.fontSize.eyebrow,
    color: colors.textMuted,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: typography.letterSpacing.wide,
    textTransform: 'uppercase',
  },
  optimalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.xxl,
  },
  optimalIconCircle: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optimalTextGroup: {
    flex: 1,
    gap: spacing.xs,
  },
  sectionTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
  },
  optimalSubtitle: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    lineHeight: typography.fontSize.body * typography.lineHeight.normal,
  },
});
