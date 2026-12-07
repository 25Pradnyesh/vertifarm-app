import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { MultiMetricChart, MetricSeries } from '../../components/charts/MultiMetricChart';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';

const METRIC_TABS = [
  { id: 'temperature', label: 'Temperature', color: colors.metrics.temperature },
  { id: 'humidity', label: 'Humidity', color: colors.metrics.humidity },
  { id: 'soil', label: 'Soil', color: colors.metrics.soilMoisture },
  { id: 'ph', label: 'pH', color: colors.metrics.ph },
  { id: 'tds', label: 'TDS', color: colors.metrics.tds },
];

const TIME_OPTIONS = [
  { value: 'Last 24 Hours', label: '24H' },
  { value: 'Last 7 Days', label: '7D' },
  { value: 'Last 30 Days', label: '30D' },
];

export default function AnalyticsScreen() {
  const { width } = useWindowDimensions();
  const [selectedMetric, setSelectedMetric] = useState('temperature');
  const [timeFilter, setTimeFilter] = useState('Last 24 Hours');
  const [showTimeDropdown, setShowTimeDropdown] = useState(false);

  // Scaled 0-100 realistic telemetry curves matching reference visual
  const seriesData: MetricSeries[] = [
    {
      id: 'temperature',
      name: 'Temperature',
      color: colors.metrics.temperature,
      data: [65, 78, 82, 70, 75, 88, 86],
      visible: true,
    },
    {
      id: 'humidity',
      name: 'Humidity',
      color: colors.metrics.humidity,
      data: [50, 56, 68, 62, 58, 64, 60],
      visible: true,
    },
    {
      id: 'soil',
      name: 'Soil Moisture',
      color: colors.metrics.soilMoisture,
      data: [42, 45, 48, 52, 46, 44, 48],
      visible: true,
    },
    {
      id: 'ph',
      name: 'pH',
      color: colors.metrics.ph,
      data: [35, 32, 40, 36, 25, 28, 30],
      visible: true,
    },
    {
      id: 'tds',
      name: 'TDS',
      color: colors.metrics.tds,
      data: [72, 70, 65, 58, 62, 60, 63],
      visible: true,
    },
  ];

  const selectedSeries = seriesData.find((series) => series.id === selectedMetric);

  return (
    <ScreenContainer scroll={true} padding={true} tabBarInset>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Analytics</Text>
        <TouchableOpacity style={styles.filterButton}>
          <Ionicons name="options-outline" size={spacing.iconSizeSmall} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.metricsPillsContainer}
        style={styles.metricsPicker}
      >
        {METRIC_TABS.map((item) => {
          const isActive = selectedMetric === item.id;
          return (
            <TouchableOpacity
              key={item.id}
              style={[styles.metricPill, isActive && styles.metricPillActive]}
              onPress={() => setSelectedMetric(item.id)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
            >
              <Text style={[styles.metricPillText, isActive && styles.selectedText]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Card style={styles.chartCard}>
        <View style={styles.chartHeader}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Metric Trends</Text>
          <TouchableOpacity
            style={styles.timeDropdownButton}
            onPress={() => setShowTimeDropdown(!showTimeDropdown)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ expanded: showTimeDropdown }}
          >
            <Text style={styles.timeDropdownText}>{timeFilter}</Text>
            <Ionicons
              name={showTimeDropdown ? 'chevron-up' : 'chevron-down'}
              size={spacing.lg}
              color={colors.textMuted}
            />
          </TouchableOpacity>
        </View>

        {showTimeDropdown && (
          <View style={styles.rangeTrack}>
            {TIME_OPTIONS.map(({ value, label }) => {
              const isActive = timeFilter === value;
              return (
                <TouchableOpacity
                  key={value}
                  style={[styles.rangePill, isActive && styles.rangePillActive]}
                  onPress={() => {
                    setTimeFilter(value);
                    setShowTimeDropdown(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={value}
                  accessibilityState={{ selected: isActive }}
                >
                  <Text style={[styles.timeDropdownText, isActive && styles.selectedText]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        {selectedSeries && (
          <View style={styles.chartSummary}>
            <Text style={styles.largeValue}>{selectedSeries.data.at(-1)}</Text>
            <Text style={styles.summaryCaption}>{selectedSeries.name} · Latest normalized value</Text>
          </View>
        )}

        <MultiMetricChart
          series={seriesData}
          timestamps={['00:00', '06:00', '12:00', '18:00', '24:00']}
          height={230}
          width={width - 2 * (spacing.screenPadding + spacing.cardPadding)}
        />
      </Card>

      <Card style={styles.insightCard}>
        <View style={styles.insightIconCircle}>
          <Ionicons name="sunny" size={spacing.iconSize} color={colors.primary} />
        </View>
        <View style={styles.insightTextGroup}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Insight</Text>
          <Text style={styles.insightDescription}>
            Temperature and humidity have been stable today.
          </Text>
        </View>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  title: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.primary,
    letterSpacing: typography.letterSpacing.tight,
  },
  filterButton: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.iconButton,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricsPicker: {
    marginBottom: spacing.lg,
  },
  metricsPillsContainer: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricPill: {
    paddingHorizontal: spacing.lg,
    minHeight: spacing.iconButton,
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
  },
  metricPillActive: {
    backgroundColor: colors.lime,
  },
  metricPillText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.medium,
    color: colors.textSecondary,
  },
  selectedText: {
    color: colors.onLime,
    fontWeight: typography.fontWeight.semibold,
  },
  chartCard: {
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  chartHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
  },
  timeDropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundSecondary,
    paddingHorizontal: spacing.md,
    minHeight: spacing.iconButton,
    borderRadius: radii.pill,
    gap: spacing.xs,
  },
  timeDropdownText: {
    fontSize: typography.fontSize.label,
    color: colors.textMuted,
    fontWeight: typography.fontWeight.medium,
  },
  rangeTrack: {
    flexDirection: 'row',
    padding: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.backgroundSecondary,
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
  chartSummary: {
    gap: spacing.xs,
  },
  largeValue: {
    fontSize: typography.fontSize.display,
    fontWeight: typography.fontWeight.bold,
    fontVariant: ['tabular-nums'],
    letterSpacing: typography.letterSpacing.display,
    color: colors.primary,
  },
  summaryCaption: {
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
  },
  insightCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  insightIconCircle: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  insightTextGroup: {
    flex: 1,
    gap: spacing.xs,
  },
  insightDescription: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    lineHeight: typography.fontSize.body * typography.lineHeight.normal,
  },
});
