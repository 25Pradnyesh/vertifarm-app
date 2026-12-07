import React, { useState, ComponentProps } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { Button } from '../../components/ui/Button';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';

type IconName = ComponentProps<typeof Ionicons>['name'];

const SENSOR_MODELS: Array<{ id: string; name: string; metric: string; icon: IconName }> = [
  { id: 'DHT22', name: 'DHT22', metric: 'Temperature & Humidity', icon: 'thermometer-outline' },
  { id: 'Capacitive', name: 'Capacitive v1.2', metric: 'Soil Moisture', icon: 'water-outline' },
  { id: 'Analog-pH', name: 'Analog Probe', metric: 'Soil pH', icon: 'flask-outline' },
  { id: 'Analog-TDS', name: 'Analog TDS Sensor', metric: 'TDS / Nutrients', icon: 'speedometer-outline' },
  { id: 'BH1750', name: 'BH1750 Ambient', metric: 'Light Lux', icon: 'sunny-outline' },
  { id: 'ESP32-CAM', name: 'ESP32-CAM', metric: 'Plant Monitoring', icon: 'camera-outline' },
];

const ZONES = ['Zone 1 (Tomatoes)', 'Zone 2 (Lettuce)', 'Zone 3 (Microgreens)'];

export default function AddSensorScreen() {
  const router = useRouter();
  const [selectedModel, setSelectedModel] = useState('DHT22');
  const [sensorName, setSensorName] = useState('Greenhouse 1 - Canopy Sensor');
  const [selectedZone, setSelectedZone] = useState('Zone 1 (Tomatoes)');
  const [pollingRate, setPollingRate] = useState('5s');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSaveSensor = async () => {
    if (!sensorName.trim()) {
      Alert.alert('Missing Field', 'Please enter a name for the sensor.');
      return;
    }

    setIsSubmitting(true);
    await new Promise((resolve) => setTimeout(resolve, 600));
    setIsSubmitting(false);

    Alert.alert(
      'Sensor Paired Successfully',
      `Device "${sensorName}" has been registered to ${selectedZone}. Telemetry will start syncing.`,
      [{ text: 'OK', onPress: () => router.back() }]
    );
  };

  return (
    <ScreenContainer scroll={false} padding={false}>
      <View style={styles.headerWrap}>
        <ScreenHeader title="Add Sensor" onBack={() => router.back()} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.sectionSubtitle}>
          Select hardware model and assign to a vertical farming zone.
        </Text>

        {/* Sensor Hardware Type Grid */}
        <Text style={styles.fieldLabel}>Hardware Model</Text>
        <View style={styles.modelGrid}>
          {SENSOR_MODELS.map((item) => {
            const isSelected = selectedModel === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.modelCard, isSelected && styles.modelCardActive]}
                onPress={() => setSelectedModel(item.id)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
              >
                <View
                  style={[
                    styles.modelIconCircle,
                    isSelected && styles.modelIconCircleActive,
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={spacing.iconSizeSmall}
                    color={isSelected ? colors.onLime : colors.textSecondary}
                  />
                </View>
                <Text style={[styles.modelName, isSelected && styles.modelNameActive]}>
                  {item.name}
                </Text>
                <Text style={styles.modelMetric}>{item.metric}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Sensor Name Input */}
        <View style={styles.inputGroup}>
          <Text style={styles.fieldLabel}>Sensor Display Name</Text>
          <View style={styles.inputWrapper}>
            <Ionicons name="hardware-chip-outline" size={spacing.iconSizeSmall} color={colors.textSecondary} />
            <TextInput
              style={styles.input}
              value={sensorName}
              onChangeText={setSensorName}
              placeholder="e.g. Canopy Temperature DHT22"
              placeholderTextColor={colors.textMuted}
            />
          </View>
        </View>

        {/* Target Zone Selection */}
        <View style={styles.inputGroup}>
          <Text style={styles.fieldLabel}>Target Zone</Text>
          <View style={styles.chipRow}>
            {ZONES.map((zone) => {
              const isSelected = selectedZone === zone;
              return (
                <TouchableOpacity
                  key={zone}
                  style={[styles.chip, isSelected && styles.chipActive]}
                  onPress={() => setSelectedZone(zone)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>
                    {zone}
                  </Text>
                  {isSelected && (
                    <Ionicons name="checkmark-circle" size={spacing.iconSizeSmall} color={colors.primary} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Sampling Frequency */}
        <View style={styles.inputGroup}>
          <Text style={styles.fieldLabel}>Sampling Frequency</Text>
          <View style={styles.frequencyRow}>
            {['1s', '5s', '15s', '30s', '60s'].map((freq) => {
              const isSelected = pollingRate === freq;
              return (
                <TouchableOpacity
                  key={freq}
                  style={[styles.freqPill, isSelected && styles.freqPillActive]}
                  onPress={() => setPollingRate(freq)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={[styles.freqText, isSelected && styles.freqTextActive]}>
                    {freq}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      </ScrollView>

      {/* Pinned Primary CTA */}
      <View style={styles.footer}>
        <Button
          title="Pair & Save Sensor"
          onPress={handleSaveSensor}
          variant="primary"
          fullWidth
          loading={isSubmitting}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerWrap: {
    paddingHorizontal: spacing.screenPadding,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: spacing.screenPadding,
    paddingBottom: spacing.xxl,
  },
  sectionSubtitle: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    lineHeight: typography.fontSize.body * typography.lineHeight.normal,
    marginBottom: spacing.xl,
  },
  fieldLabel: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.sm,
  },
  modelGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.cardGap,
    marginBottom: spacing.xl,
  },
  modelCard: {
    width: '48%',
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    padding: spacing.cardPadding,
    alignItems: 'flex-start',
    shadowColor: colors.shadowColor,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  modelCardActive: {
    backgroundColor: colors.limeSoft,
  },
  modelIconCircle: {
    width: spacing.huge,
    height: spacing.huge,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  modelIconCircleActive: {
    backgroundColor: colors.lime,
  },
  modelName: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.xs / 2,
  },
  modelNameActive: {
    color: colors.primary,
  },
  modelMetric: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
  },
  inputGroup: {
    marginBottom: spacing.xl,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radii.input,
    paddingHorizontal: spacing.inputPadding,
    paddingVertical: spacing.md + 2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: {
    flex: 1,
    marginLeft: spacing.sm,
    fontSize: typography.fontSize.input,
    color: colors.textPrimary,
  },
  chipRow: {
    flexDirection: 'column',
    gap: spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radii.input,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.limeSoft,
    borderColor: colors.limeDeep,
  },
  chipText: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    fontWeight: typography.fontWeight.medium,
  },
  chipTextActive: {
    color: colors.primary,
    fontWeight: typography.fontWeight.semibold,
  },
  frequencyRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  freqPill: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.surface,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  freqPillActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  freqText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.medium,
    color: colors.textSecondary,
  },
  freqTextActive: {
    color: colors.onLime,
    fontWeight: typography.fontWeight.semibold,
  },
  footer: {
    paddingHorizontal: spacing.screenPadding,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    backgroundColor: colors.background,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
});
