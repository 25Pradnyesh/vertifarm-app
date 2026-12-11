import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  ScrollView,
  Share,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { goBack } from '../../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { IconButton } from '../../components/ui/IconButton';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { aiService } from '../../services/aiService';
import { ScanDiagnosisResponse, AIScan } from '../../types';

function ScanPhoto({ scan, sourceUri }: { scan: AIScan; sourceUri?: string }) {
  const [failedUris, setFailedUris] = useState<string[]>([]);
  const uri = [scan.imageUrl, sourceUri].find((candidate) => candidate && !failedUris.includes(candidate));

  if (uri) {
    return (
      <Image
        key={uri}
        source={{ uri }}
        style={styles.leafPhoto}
        resizeMode="cover"
        onError={() => setFailedUris((previous) => [...previous, uri])}
        accessibilityLabel={`Scanned ${scan.plantType || 'leaf'} photo`}
      />
    );
  }

  return (
    <View style={[styles.leafPhoto, styles.photoPlaceholder]}>
      <Ionicons name="image-outline" size={36} color={colors.textInverse} />
      <Text style={styles.photoPlaceholderText}>Photo unavailable</Text>
    </View>
  );
}

export default function AIScanResultScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ diagnosis?: string; id?: string; sourceUri?: string }>();
  const [scan, setScan] = useState<ScanDiagnosisResponse | AIScan | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    if (params.diagnosis) {
      try {
        const parsed = JSON.parse(params.diagnosis) as ScanDiagnosisResponse;
        setScan(parsed);
        return;
      } catch (err) {
        console.warn('Failed to parse diagnosis from params:', err);
      }
    }

    if (params.id) {
      aiService
        .getScanById(params.id)
        .then((found) => (found ? setScan(found) : setLoadFailed(true)))
        .catch(() => setLoadFailed(true));
      return;
    }

    aiService
      .getRecentScans()
      .then((scans) => (scans.length > 0 ? setScan(scans[0]) : setLoadFailed(true)))
      .catch(() => setLoadFailed(true));
  }, [params.diagnosis, params.id]);

  const diagnosisResponse = scan as ScanDiagnosisResponse | null;
  const isNonLeaf =
    scan?.isLeaf === false ||
    scan?.rejectionReason === 'non_leaf_detected';
  const isUnsupportedCrop =
    scan?.cropStatus === 'rejected' ||
    scan?.rejectionReason === 'unsupported_crop';
  const isUncertainCrop =
    scan?.cropStatus === 'uncertain' ||
    scan?.rejectionReason === 'uncertain_crop';
  const isRejected =
    isNonLeaf ||
    isUnsupportedCrop ||
    isUncertainCrop ||
    scan?.status === 'rejected';
  const isHealthy = scan?.isHealthy ?? true;
  const confidence = scan?.confidence ?? 0;
  const isUncertain = diagnosisResponse?.isUncertain ?? confidence < 60;
  const topPredictions = diagnosisResponse?.topPredictions || [];

  const recommendations = scan?.recommendations && scan.recommendations.length > 0
    ? scan.recommendations
    : isNonLeaf
    ? [
        'Position the mobile camera 10–20 cm above a single plant canopy.',
        'Avoid capturing hands, growers, greenhouse framing, or floor media.',
        'Ensure uniform diffuse lighting without direct glare or deep shadows.',
        'Focus on a single cluster of coriander or fenugreek foliage.',
      ]
    : isUnsupportedCrop
    ? [
        'VertiFarm AI currently diagnoses coriander and fenugreek crops.',
        'Ensure the camera is focused on supported vertical farm foliage.',
        'Avoid uploading non-target foliage (e.g. lettuce, monstera, tomato, or weeds).',
        'Capture a single leaf in uniform diffuse lighting for best accuracy.',
      ]
    : isUncertainCrop
    ? [
        'Crop classification confidence is below the required certainty threshold.',
        'Position the camera 10–20 cm directly above a single healthy or diseased leaf.',
        'Ensure adequate, non-reflective lighting across the plant surface.',
        'Avoid partial occlusions, extreme blur, or multiple overlapping crop species.',
      ]
    : isHealthy
    ? [
        'Foliage demonstrates strong chlorophyll density and healthy leaf morphology.',
        'Maintain current EC, pH, and photoperiod targets.',
        'Ensure continuous air circulation to prevent microclimate moisture pockets.',
      ]
    : [
        'Isolate symptomatic plants or affected trays immediately.',
        'Prune severely spotted or necrotic foliage with sterilized tools.',
        'Adjust greenhouse canopy humidity below 65% RH to suppress sporulation.',
        'Apply targeted organic or copper-based treatment as indicated.',
      ];

  const handleShare = async () => {
    try {
      await Share.share({
        message: `VertiFarm AI Diagnosis: ${scan?.plantType || 'Plant'} - ${
          scan?.diseaseName || 'Healthy'
        } (${confidence.toFixed(1)}% confidence).`,
      });
    } catch (err) {
      console.warn('Share dismissed or failed', err);
    }
  };

  const getStatusColor = () => {
    if (isUncertain) return colors.status.warning.primary;
    if (isHealthy) return colors.status.healthy.primary;
    return colors.status.critical.primary;
  };

  // Never show a default diagnosis: wait for a real scan, or say it is unavailable.
  if (!scan) {
    return (
      <ScreenContainer scroll={false} padding={true}>
        <View style={styles.emptyState}>
          {loadFailed ? (
            <>
              <Ionicons name="leaf-outline" size={40} color={colors.textSecondary} />
              <Text style={styles.emptyTitle}>Diagnosis unavailable</Text>
              <Text style={styles.emptyBody}>
                This scan could not be loaded. Scan the leaf again, or check your connection.
              </Text>
              <Button title="Scan a leaf" onPress={() => router.replace('/ai/camera')} />
              <Button title="Go back" variant="ghost" onPress={() => goBack('/ai-scan')} />
            </>
          ) : (
            <>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={styles.emptyBody}>Loading diagnosis…</Text>
            </>
          )}
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader
        title="Identification"
        onBack={() => goBack('/ai-scan')}
        right={
          <IconButton icon="share-outline" onPress={handleShare} accessibilityLabel="Share diagnosis" />
        }
      />

      {/* Hero Leaf Photograph */}
      <View style={styles.imageCard}>
        <ScanPhoto key={scan.id} scan={scan} sourceUri={params.sourceUri} />
        <View style={styles.cropBadgeOverlay}>
          <Text style={styles.cropBadgeText}>
            {isNonLeaf
              ? 'Non-Leaf Detected'
              : isUnsupportedCrop
              ? 'Unsupported Crop'
              : isUncertainCrop
              ? 'Uncertain Crop'
              : (scan?.cropName || scan?.plantType || 'Crop')}
          </Text>
        </View>
        {!isRejected && (
          <View style={styles.matchPill}>
            <Text style={styles.matchPillText}>{confidence.toFixed(0)}% match</Text>
          </View>
        )}
      </View>

      {/* Uncertainty or Rejection Warning Banner */}
      {isNonLeaf ? (
        <View style={styles.rejectionCard}>
          <View style={styles.rejectionIconWrapper}>
            <Ionicons name="alert-circle" size={24} color={colors.status.warning.primary} />
          </View>
          <View style={styles.rejectionContent}>
            <Text style={styles.rejectionTitle}>No Suitable Leaf Detected</Text>
            <Text style={styles.rejectionDescription}>
              {diagnosisResponse?.uncertaintyMessage ||
                'The uploaded photograph does not appear to contain coriander or fenugreek foliage. Non-leaf objects (faces, hands, pots, floors) cannot be diagnosed.'}
            </Text>
          </View>
        </View>
      ) : isUnsupportedCrop ? (
        <View style={styles.rejectionCard}>
          <View style={styles.rejectionIconWrapper}>
            <Ionicons name="alert-circle" size={24} color={colors.status.warning.primary} />
          </View>
          <View style={styles.rejectionContent}>
            <Text style={styles.rejectionTitle}>Unsupported Plant Foliage</Text>
            <Text style={styles.rejectionDescription}>
              {diagnosisResponse?.uncertaintyMessage ||
                'The uploaded plant foliage does not match supported crops (Coriander or Fenugreek). VertiFarm currently supports disease diagnosis exclusively for Coriander and Fenugreek.'}
            </Text>
          </View>
        </View>
      ) : isUncertainCrop ? (
        <View style={styles.uncertaintyCard}>
          <View style={styles.uncertaintyIconWrapper}>
            <Ionicons name="warning-outline" size={22} color={colors.status.warning.primary} />
          </View>
          <View style={styles.uncertaintyContent}>
            <Text style={styles.uncertaintyTitle}>Crop Identification Inconclusive</Text>
            <Text style={styles.uncertaintyDescription}>
              {diagnosisResponse?.uncertaintyMessage ||
                'Crop classification confidence is below the required 70% threshold. Please upload a clearer photograph focusing on a single coriander or fenugreek leaf.'}
            </Text>
          </View>
        </View>
      ) : isUncertain ? (
        <View style={styles.uncertaintyCard}>
          <View style={styles.uncertaintyIconWrapper}>
            <Ionicons name="warning-outline" size={22} color={colors.status.warning.primary} />
          </View>
          <View style={styles.uncertaintyContent}>
            <Text style={styles.uncertaintyTitle}>Low Confidence / Ambiguous</Text>
            <Text style={styles.uncertaintyDescription}>
              {diagnosisResponse?.uncertaintyMessage ||
                'Confidence is below the 0.60 diagnostic threshold. Symptoms may be early-stage or image lighting was non-optimal. Physical inspection recommended.'}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Disease Diagnosis Overview Card or Rejection Status Card */}
      {isNonLeaf ? (
        <Card variant="default" padding="large" style={styles.diagnosisCard}>
          <View style={styles.diagnosisHeaderRow}>
            <View>
              <Text style={styles.sectionLabel}>Gatekeeper Status</Text>
              <Text style={styles.diseaseTitle}>Input Rejected</Text>
            </View>
            <Badge
              status="warning"
              label="Non-Leaf"
              size="medium"
            />
          </View>

          <View style={styles.confidenceRow}>
            <Text style={styles.confidenceLabel}>Non-Leaf Rejection Score</Text>
            <Text style={[styles.confidenceValue, { color: colors.status.warning.primary }]}>
              {scan?.gatekeeperConfidence != null
                ? `${(scan.gatekeeperConfidence > 1 ? scan.gatekeeperConfidence : scan.gatekeeperConfidence * 100).toFixed(1)}%`
                : '98.0%'}
            </Text>
          </View>

          <Text style={styles.rejectionNoticeText}>
            VertiSense AI Stage 1 Gatekeeper filtered out this image before disease inference to prevent inaccurate agricultural diagnoses on non-crop items.
          </Text>
        </Card>
      ) : isUnsupportedCrop ? (
        <Card variant="default" padding="large" style={styles.diagnosisCard}>
          <View style={styles.diagnosisHeaderRow}>
            <View>
              <Text style={styles.sectionLabel}>Crop Classifier Status</Text>
              <Text style={styles.diseaseTitle}>Input Rejected</Text>
            </View>
            <Badge
              status="warning"
              label="Unsupported Crop"
              size="medium"
            />
          </View>

          <View style={styles.confidenceRow}>
            <Text style={styles.confidenceLabel}>Unsupported Rejection Score</Text>
            <Text style={[styles.confidenceValue, { color: colors.status.warning.primary }]}>
              {scan?.cropConfidence != null
                ? `${(scan.cropConfidence > 1 ? scan.cropConfidence : scan.cropConfidence * 100).toFixed(1)}%`
                : '95.0%'}
            </Text>
          </View>

          <Text style={styles.rejectionNoticeText}>
            VertiSense AI Stage 2 Crop Identifier filtered out this foliage before disease inference to prevent misdiagnosing unsupported plant species.
          </Text>
        </Card>
      ) : isUncertainCrop ? (
        <Card variant="default" padding="large" style={styles.diagnosisCard}>
          <View style={styles.diagnosisHeaderRow}>
            <View>
              <Text style={styles.sectionLabel}>Crop Classifier Status</Text>
              <Text style={styles.diseaseTitle}>Identity Uncertain</Text>
            </View>
            <Badge
              status="warning"
              label="Uncertain Crop"
              size="medium"
            />
          </View>

          <View style={styles.confidenceRow}>
            <Text style={styles.confidenceLabel}>Top Identification Confidence</Text>
            <Text style={[styles.confidenceValue, { color: colors.status.warning.primary }]}>
              {scan?.cropConfidence != null
                ? `${(scan.cropConfidence > 1 ? scan.cropConfidence : scan.cropConfidence * 100).toFixed(1)}%`
                : '55.0%'}
            </Text>
          </View>

          <Text style={styles.rejectionNoticeText}>
            VertiSense AI Stage 2 Crop Identifier could not identify the foliage with high certainty (&gt;70%). The system fail-closed to protect disease diagnostics.
          </Text>
        </Card>
      ) : (
        <>
          {/* Identification title (MOSS reference) */}
          <View style={styles.idBlock}>
            <Text style={styles.idTitle}>{scan?.diseaseName || 'Healthy'}</Text>
            <Text style={styles.idSubtitle}>{scan?.cropName || scan?.plantType || 'Crop'}</Text>
          </View>

          {/* Evidence rows: label left, verdict + status dot right */}
          <Card variant="default" padding="none" style={styles.evidenceCard}>
            {[
              {
                icon: 'leaf-outline' as const,
                label: 'Leaf condition',
                verdict: isHealthy ? 'Healthy' : isUncertain ? 'Uncertain' : 'Disease detected',
                dot: getStatusColor(),
              },
              {
                icon: 'pulse-outline' as const,
                label: 'Model confidence',
                verdict: `${confidence.toFixed(1)}%`,
                dot: getStatusColor(),
              },
              ...(scan?.cropConfidence != null
                ? [
                    {
                      icon: 'flower-outline' as const,
                      label: 'Crop identified',
                      verdict: `${(scan.cropConfidence > 1
                        ? scan.cropConfidence
                        : scan.cropConfidence * 100
                      ).toFixed(1)}%`,
                      dot: colors.status.healthy.primary,
                    },
                  ]
                : []),
            ].map((row, index, rows) => (
              <View
                key={row.label}
                style={[styles.evidenceRow, index < rows.length - 1 && styles.recItemDivider]}
                accessible
                accessibilityLabel={`${row.label}: ${row.verdict}`}
              >
                <Ionicons name={row.icon} size={18} color={colors.textSecondary} />
                <Text style={styles.evidenceLabel}>{row.label}</Text>
                <Text style={styles.evidenceVerdict}>{row.verdict}</Text>
                <View style={[styles.evidenceDot, { backgroundColor: row.dot }]} />
              </View>
            ))}
          </Card>
        </>
      )}

      {/* Top Multi-Class Predictions (only when diagnosed and available) */}
      {!isRejected && topPredictions.length > 0 && (
        <Card variant="default" padding="large" style={styles.predictionsCard}>
          <Text style={styles.recHeading}>Multi-Class Probabilities</Text>
          <Text style={styles.predictionsSubtitle}>
            MobileNetV3 Softmax distribution across all 6 classes
          </Text>

          <View style={styles.predictionsList}>
            {topPredictions.map((pred, idx) => (
              <View key={`pred-${idx}`} style={styles.predictionRow}>
                <View style={styles.predictionLabelGroup}>
                  <Text style={styles.predictionCropText}>
                    {pred.crop} —{' '}
                    <Text style={pred.is_healthy ? styles.healthyText : styles.diseaseText}>
                      {pred.disease}
                    </Text>
                  </Text>
                  <Text style={styles.predictionPercent}>
                    {pred.confidence.toFixed(1)}%
                  </Text>
                </View>
                <View style={styles.miniBarTrack}>
                  <View
                    style={[
                      styles.miniBarFill,
                      {
                        width: `${Math.min(100, Math.max(2, pred.confidence))}%`,
                        backgroundColor: pred.is_healthy
                          ? colors.status.healthy.primary
                          : idx === 0
                          ? colors.status.critical.primary
                          : colors.textMuted,
                      },
                    ]}
                  />
                </View>
              </View>
            ))}
          </View>
        </Card>
      )}

      {/* Agronomic Recommendations Section or Foliage Capture Guidance */}
      <Card variant="default" padding="large" style={styles.recommendationsCard}>
        <View style={styles.recHeaderRow}>
          <Ionicons
            name={isRejected ? 'information-circle-outline' : 'shield-checkmark-outline'}
            size={20}
            color={colors.primary}
          />
          <Text style={styles.recHeading}>
            {isRejected ? 'Foliage Capture Guidance' : 'Agronomic Recommendations'}
          </Text>
        </View>

        {recommendations.map((item, index) => (
          <View
            key={`rec-${index}`}
            style={[styles.recItem, index < recommendations.length - 1 && styles.recItemDivider]}
          >
            <View style={styles.bulletDot}>
              <Ionicons name="checkmark" size={12} color={colors.onLime} />
            </View>
            <Text style={styles.recText}>{item}</Text>
          </View>
        ))}
      </Card>

      {/* Bottom Action Buttons */}
      <View style={styles.buttonWrapper}>
        <Button
          title={isRejected ? 'Retake leaf photo' : 'Scan another plant'}
          onPress={() => router.push('/ai/camera')}
          variant="primary"
          fullWidth
          style={styles.actionBtn}
        />
        <Button
          title="View scan history"
          onPress={() => router.push('/history')}
          variant="ghost"
          fullWidth
        />
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  idBlock: {
    marginBottom: spacing.lg,
  },
  idTitle: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.tight,
    color: colors.textPrimary,
  },
  idSubtitle: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  evidenceCard: {
    marginBottom: spacing.md,
    paddingHorizontal: spacing.cardPadding,
  },
  evidenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  evidenceLabel: {
    flex: 1,
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.medium,
    color: colors.textPrimary,
  },
  evidenceVerdict: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  evidenceDot: {
    width: 8,
    height: 8,
    borderRadius: radii.pill,
  },
  photoPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  photoPlaceholderText: {
    fontSize: typography.fontSize.label,
    color: colors.textInverse,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xxl,
  },
  emptyTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  emptyBody: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: typography.fontSize.body * typography.lineHeight.relaxed,
  },
  imageCard: {
    width: '100%',
    height: 280,
    marginBottom: spacing.xxl,
    position: 'relative',
  },
  leafPhoto: {
    width: '100%',
    height: '100%',
    borderRadius: radii.sheet,
    backgroundColor: colors.primary,
  },
  matchPill: {
    position: 'absolute',
    bottom: -16,
    alignSelf: 'center',
    backgroundColor: colors.lime,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: 3,
    borderColor: colors.background,
  },
  matchPillText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.bold,
    color: colors.onLime,
    fontVariant: ['tabular-nums'],
  },
  cropBadgeOverlay: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.md,
    backgroundColor: colors.scrim,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    borderRadius: radii.pill,
  },
  cropBadgeText: {
    color: colors.textInverse,
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.bold,
  },
  uncertaintyCard: {
    flexDirection: 'row',
    backgroundColor: colors.status.warning.background,
    borderRadius: radii.card,
    padding: spacing.md,
    marginBottom: spacing.md,
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  uncertaintyIconWrapper: {
    marginTop: 2,
  },
  uncertaintyContent: {
    flex: 1,
  },
  uncertaintyTitle: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.bold,
    color: colors.status.warning.text,
    marginBottom: 2,
  },
  uncertaintyDescription: {
    fontSize: typography.fontSize.caption,
    color: colors.status.warning.text,
    lineHeight: 17,
  },
  rejectionCard: {
    flexDirection: 'row',
    backgroundColor: colors.status.warning.background,
    borderRadius: radii.card,
    padding: spacing.md,
    marginBottom: spacing.md,
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  rejectionIconWrapper: {
    marginTop: 2,
  },
  rejectionContent: {
    flex: 1,
  },
  rejectionTitle: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.bold,
    color: colors.status.warning.text,
    marginBottom: spacing.xs,
  },
  rejectionDescription: {
    fontSize: typography.fontSize.label,
    color: colors.status.warning.text,
    lineHeight: 18,
  },
  rejectionNoticeText: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  diagnosisCard: {
    marginBottom: spacing.md,
  },
  diagnosisHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.md,
  },
  sectionLabel: {
    fontSize: typography.fontSize.eyebrow,
    color: colors.textMuted,
    fontWeight: typography.fontWeight.semibold,
    marginBottom: spacing.xs,
    textTransform: 'uppercase',
    letterSpacing: typography.letterSpacing.wide,
  },
  diseaseTitle: {
    fontSize: typography.fontSize.metricValue + 2,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.tight,
    color: colors.textPrimary,
  },
  confidenceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: spacing.xs,
  },
  confidenceLabel: {
    fontSize: typography.fontSize.label,
    color: colors.textSecondary,
    fontWeight: typography.fontWeight.medium,
  },
  confidenceValue: {
    fontSize: typography.fontSize.metricValue,
    fontVariant: ['tabular-nums'],
    fontWeight: typography.fontWeight.bold,
  },
  predictionsCard: {
    marginBottom: spacing.md,
  },
  predictionsSubtitle: {
    fontSize: typography.fontSize.caption,
    color: colors.textMuted,
    marginBottom: spacing.lg,
    marginTop: 2,
  },
  predictionsList: {
    gap: spacing.md,
  },
  predictionRow: {
    gap: 4,
  },
  predictionLabelGroup: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  predictionCropText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.medium,
    color: colors.textPrimary,
  },
  healthyText: {
    color: colors.status.healthy.primary,
    fontWeight: typography.fontWeight.bold,
  },
  diseaseText: {
    color: colors.textPrimary,
    fontWeight: typography.fontWeight.semibold,
  },
  predictionPercent: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.bold,
    color: colors.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  miniBarTrack: {
    height: 6,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  miniBarFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  recommendationsCard: {
    marginBottom: spacing.xl,
  },
  recHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  recHeading: {
    fontSize: typography.fontSize.cardTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  recItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
  },
  recItemDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  bulletDot: {
    width: 22,
    height: 22,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  recText: {
    fontSize: typography.fontSize.body,
    color: colors.textPrimary,
    lineHeight: 20,
    flex: 1,
  },
  buttonWrapper: {
    gap: spacing.sm,
    marginBottom: spacing.xxl,
  },
  actionBtn: {
    marginBottom: spacing.xs,
  },
});
