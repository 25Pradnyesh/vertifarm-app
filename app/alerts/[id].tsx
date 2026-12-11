import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Alert } from 'react-native';
import { useLocalSearchParams, useRouter, Href } from 'expo-router';
import { goBack } from '../../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { alertService } from '../../services/alertService';
import { AlertItem } from '../../types';

export default function AlertDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [alert, setAlert] = useState<AlertItem | null>(null);
  const [isResolving, setIsResolving] = useState(false);

  useEffect(() => {
    if (id) {
      alertService.getAlertById(id).then(setAlert);
    }
  }, [id]);

  const handleResolve = async () => {
    if (!id) return;
    setIsResolving(true);
    const resolved = await alertService.resolveAlert(id);
    setIsResolving(false);
    if (!resolved) {
      Alert.alert('Unable to resolve alert', 'The alert is still open. Check your connection and try again.');
      return;
    }
    Alert.alert('Alert resolved', 'This alert is marked as resolved.', [
      { text: 'Done', onPress: () => goBack('/alerts') },
    ]);
  };

  const getSeverityColor = (sev?: string) => {
    if (sev === 'critical') return colors.status.critical.primary;
    if (sev === 'warning') return colors.status.warning.primary;
    return colors.status.healthy.primary;
  };

  const getSeverityBg = (sev?: string) => {
    if (sev === 'critical') return colors.status.critical.background;
    if (sev === 'warning') return colors.status.warning.background;
    return colors.status.healthy.background;
  };

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader title="Alert Details" onBack={() => goBack('/alerts')} />

      {/* Hero Severity Card */}
      <Card variant="default" padding="large" style={styles.heroCard}>
        <View
          style={[
            styles.heroIconCircle,
            { backgroundColor: getSeverityBg(alert?.severity) },
          ]}
        >
          <Ionicons
            name={alert?.severity === 'info' ? 'checkmark-circle' : 'warning'}
            size={spacing.iconSizeLarge + spacing.sm}
            color={getSeverityColor(alert?.severity)}
          />
        </View>

        <Text style={styles.alertTitle}>{alert?.title || 'Alert'}</Text>
        <Text style={styles.alertTime}>
          {alert?.timestamp} • {alert?.zoneName || 'Greenhouse 1'}
        </Text>

        <Badge
          status={alert?.severity || 'warning'}
          label={alert?.severity ? alert.severity.toUpperCase() : 'ALERT'}
          variant="subtle"
          size="medium"
        />
      </Card>

      {/* Telemetry Evidence Card (MOSS Identification pattern) */}
      <Text style={styles.eyebrow}>Telemetry Evidence</Text>
      <Card variant="default" padding="none" style={styles.evidenceCard}>
        <View style={styles.evidenceRow}>
          <View style={styles.evidenceLeft}>
            <View style={styles.evidenceIconDisc}>
              <Ionicons name="pulse-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.evidenceLabel}>Current Value</Text>
          </View>
          <View style={styles.evidenceRight}>
            <Text style={[styles.evidenceVerdictStrong, { color: getSeverityColor(alert?.severity) }]}>
              {alert?.currentValue || '--'}
            </Text>
            <View style={[styles.statusDot, { backgroundColor: getSeverityColor(alert?.severity) }]} />
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.evidenceRow}>
          <View style={styles.evidenceLeft}>
            <View style={styles.evidenceIconDisc}>
              <Ionicons name="speedometer-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.evidenceLabel}>Threshold Trigger</Text>
          </View>
          <View style={styles.evidenceRight}>
            <Text style={styles.evidenceVerdict}>{alert?.thresholdValue || '--'}</Text>
            <View style={[styles.statusDot, { backgroundColor: colors.primary }]} />
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.evidenceRow}>
          <View style={styles.evidenceLeft}>
            <View style={styles.evidenceIconDisc}>
              <Ionicons name="leaf-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.evidenceLabel}>Zone</Text>
          </View>
          <View style={styles.evidenceRight}>
            <Text style={styles.evidenceVerdict}>{alert?.zoneName || 'Greenhouse 1'}</Text>
            <View style={[styles.statusDot, { backgroundColor: colors.status.info.primary }]} />
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.evidenceRow}>
          <View style={styles.evidenceLeft}>
            <View style={styles.evidenceIconDisc}>
              <Ionicons name="shield-checkmark-outline" size={spacing.iconSizeSmall} color={colors.primary} />
            </View>
            <Text style={styles.evidenceLabel}>Status</Text>
          </View>
          <View style={styles.evidenceRight}>
            <Text style={styles.evidenceVerdict}>
              {alert?.isResolved ? 'Resolved' : 'Active'}
            </Text>
            <View
              style={[
                styles.statusDot,
                {
                  backgroundColor: alert?.isResolved
                    ? colors.status.healthy.primary
                    : colors.status.warning.primary,
                },
              ]}
            />
          </View>
        </View>
      </Card>

      {/* Agronomic Recommendation */}
      <Text style={styles.eyebrow}>Guidance</Text>
      <Card variant="default" padding="large" style={styles.recommendationCard}>
        <View style={styles.recHeader}>
          <View style={styles.recIconDisc}>
            <Ionicons name="bulb-outline" size={spacing.iconSizeSmall} color={colors.primary} />
          </View>
          <Text style={styles.recTitle}>Recommended Action</Text>
        </View>
        <Text style={styles.recBody}>
          {alert?.recommendation || 'Check the greenhouse zone and restore environmental settings to baseline.'}
        </Text>
      </Card>

      {/* Action Buttons */}
      <View style={styles.actionsContainer}>
        {alert?.metric && (
          <Button
            title="Inspect Live Telemetry"
            onPress={() => router.push(`/live-data/${alert.metric}` as Href)}
            variant="secondary"
            fullWidth
          />
        )}

        <Button
          title={alert?.isResolved ? 'Resolved' : 'Mark as Resolved'}
          onPress={handleResolve}
          variant="primary"
          fullWidth
          loading={isResolving}
          disabled={alert?.isResolved}
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    alignItems: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.sectionGap,
  },
  heroIconCircle: {
    width: spacing.massive + spacing.xxl,
    height: spacing.massive + spacing.xxl,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  alertTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  alertTime: {
    fontSize: typography.fontSize.label,
    color: colors.textSecondary,
    marginBottom: spacing.md,
  },
  eyebrow: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textMuted,
    letterSpacing: typography.letterSpacing.wide,
    textTransform: 'uppercase',
    marginBottom: spacing.sm,
  },
  evidenceCard: {
    marginBottom: spacing.sectionGap,
    paddingHorizontal: spacing.cardPadding,
  },
  evidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md + 2,
    gap: spacing.md,
  },
  evidenceLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  evidenceIconDisc: {
    width: spacing.huge - spacing.xs,
    height: spacing.huge - spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evidenceLabel: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.medium,
    color: colors.textPrimary,
  },
  evidenceRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  evidenceVerdict: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.medium,
    color: colors.textSecondary,
  },
  evidenceVerdictStrong: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.bold,
  },
  statusDot: {
    width: spacing.sm,
    height: spacing.sm,
    borderRadius: radii.pill,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
  },
  recommendationCard: {
    marginBottom: spacing.sectionGap,
  },
  recHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  recIconDisc: {
    width: spacing.huge - spacing.xs,
    height: spacing.huge - spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recTitle: {
    fontSize: typography.fontSize.cardTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  recBody: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    lineHeight: typography.fontSize.body * typography.lineHeight.relaxed,
  },
  actionsContainer: {
    gap: spacing.md,
    marginBottom: spacing.xxl,
  },
});
