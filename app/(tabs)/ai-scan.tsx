import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ImageBackground } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { Card } from '../../components/ui/Card';
import { IconButton } from '../../components/ui/IconButton';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { aiService } from '../../services/aiService';
import { AIScan } from '../../types';

export default function AIScanScreen() {
  const router = useRouter();
  const [scans, setScans] = useState<AIScan[]>([]);

  useEffect(() => {
    aiService.getRecentScans().then(setScans);
  }, []);

  return (
    <ScreenContainer scroll={true} padding={true} tabBarInset>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>AI plant health</Text>
          <Text style={styles.title}>Leaf scanner</Text>
        </View>
        <IconButton
          icon="time-outline"
          onPress={() => router.push('/history')}
          accessibilityLabel="Scan history"
        />
      </View>

      {/* Scanner hero (MOSS camera reference) */}
      <TouchableOpacity
        onPress={() => router.push('/ai/camera')}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel="Start a leaf scan"
        accessibilityHint="Opens the camera to check a leaf for disease"
      >
        <ImageBackground
          source={{ uri: 'https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?w=900' }}
          style={styles.hero}
          imageStyle={styles.heroImage}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        >
          <View style={styles.heroScrim} />
          <View style={styles.frame}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
            <View style={styles.scanLine} />
          </View>
          <View style={styles.heroFooter}>
            <View style={styles.heroTextGroup}>
              <Text style={styles.heroTitle}>Scan a leaf</Text>
              <Text style={styles.heroSubtitle}>Keep the leaf inside the frame</Text>
            </View>
            <View style={styles.captureOuter}>
              <View style={styles.captureInner}>
                <Ionicons name="camera" size={22} color={colors.onLime} />
              </View>
            </View>
          </View>
        </ImageBackground>
      </TouchableOpacity>

      {/* Automatic monitoring note */}
      <Card variant="default" padding="medium" style={styles.monitoringCard}>
        <View style={styles.monitoringRow}>
          <View style={styles.leafIconCircle}>
            <Ionicons name="leaf" size={20} color={colors.primary} />
          </View>
          <View style={styles.monitoringTextGroup}>
            <Text style={styles.monitoringTitle}>Automatic plant monitoring</Text>
            <Text style={styles.monitoringSubtitle}>
              Images are captured automatically and analyzed for plant health.
            </Text>
          </View>
        </View>
      </Card>

      {/* Recent Scans Section Header */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent scans</Text>
        <TouchableOpacity
          onPress={() => router.push('/history')}
          accessibilityRole="button"
          accessibilityLabel="View all scans"
        >
          <Text style={styles.viewAllText}>View all</Text>
        </TouchableOpacity>
      </View>

      {/* Scans List */}
      <View style={styles.scansList}>
        {scans.map((scan) => (
          <TouchableOpacity
            key={scan.id}
            onPress={() => router.push({ pathname: '/ai/result', params: { id: scan.id } })}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${scan.diseaseName}, ${scan.plantType}, ${scan.confidence}% match`}
          >
            <Card variant="default" padding="small" style={styles.scanCard}>
              <View style={styles.scanRow}>
                {/* Plant Thumbnail */}
                {scan.imageUrl ? (
                  <Image
                    source={{ uri: scan.imageUrl }}
                    style={styles.scanThumbnail}
                    resizeMode="cover"
                  />
                ) : (
                  <View style={[styles.scanThumbnail, styles.thumbPlaceholder]}>
                    <Ionicons name="leaf-outline" size={22} color={colors.primary} />
                  </View>
                )}

                {/* Scan Info */}
                <View style={styles.scanInfo}>
                  <Text style={styles.diseaseName} numberOfLines={1}>
                    {scan.diseaseName}
                  </Text>
                  <Text style={styles.plantType} numberOfLines={1}>
                    {scan.plantType} · {scan.timestamp}
                  </Text>
                  <View style={styles.confidencePill}>
                    <Text style={styles.confidenceText}>{scan.confidence}% match</Text>
                  </View>
                </View>

                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </View>
            </Card>
          </TouchableOpacity>
        ))}
      </View>
    </ScreenContainer>
  );
}

const CORNER = 28;

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  eyebrow: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    letterSpacing: typography.letterSpacing.wide,
    textTransform: 'uppercase',
    color: colors.textMuted,
    marginBottom: 2,
  },
  title: {
    fontSize: typography.fontSize.screenTitle,
    fontWeight: typography.fontWeight.bold,
    letterSpacing: typography.letterSpacing.tight,
    color: colors.textPrimary,
  },
  hero: {
    height: 380,
    borderRadius: radii.sheet,
    overflow: 'hidden',
    backgroundColor: colors.ink,
    padding: spacing.lg,
    justifyContent: 'flex-end',
    marginBottom: spacing.lg,
  },
  heroImage: {
    borderRadius: radii.sheet,
  },
  heroScrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.scrim,
  },
  frame: {
    position: 'absolute',
    top: spacing.huge,
    left: spacing.huge + spacing.sm,
    right: spacing.huge + spacing.sm,
    bottom: 120,
    justifyContent: 'center',
  },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: colors.lime,
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: radii.xl },
  cornerTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: radii.xl },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: radii.xl,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: radii.xl,
  },
  scanLine: {
    height: 2,
    marginHorizontal: spacing.md,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    opacity: 0.8,
  },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroTextGroup: {
    flex: 1,
  },
  heroTitle: {
    fontSize: typography.fontSize.sectionTitle + 3,
    fontWeight: typography.fontWeight.bold,
    color: colors.textInverse,
  },
  heroSubtitle: {
    fontSize: typography.fontSize.caption,
    color: colors.textInverse,
    opacity: 0.8,
    marginTop: 2,
  },
  captureOuter: {
    width: 68,
    height: 68,
    borderRadius: radii.pill,
    borderWidth: 3,
    borderColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureInner: {
    width: 54,
    height: 54,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monitoringCard: {
    marginBottom: spacing.sectionGap,
  },
  monitoringRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  leafIconCircle: {
    width: spacing.iconButton,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  monitoringTextGroup: {
    flex: 1,
  },
  monitoringTitle: {
    fontSize: typography.fontSize.body,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: 2,
  },
  monitoringSubtitle: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
    lineHeight: typography.fontSize.caption * typography.lineHeight.normal,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    fontSize: typography.fontSize.sectionTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  viewAllText: {
    fontSize: typography.fontSize.label,
    color: colors.primaryLight,
    fontWeight: typography.fontWeight.semibold,
  },
  scansList: {
    gap: spacing.md,
    paddingBottom: spacing.xxl,
  },
  scanCard: {
    paddingRight: spacing.lg,
  },
  scanRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scanThumbnail: {
    width: 76,
    height: 76,
    borderRadius: radii.lg,
    backgroundColor: colors.backgroundSecondary,
    marginRight: spacing.md,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.limeSoft,
  },
  scanInfo: {
    flex: 1,
    gap: 3,
  },
  diseaseName: {
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
  },
  plantType: {
    fontSize: typography.fontSize.caption,
    color: colors.textSecondary,
  },
  confidencePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.lime,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: radii.pill,
    marginTop: 2,
  },
  confidenceText: {
    fontSize: typography.fontSize.small,
    fontWeight: typography.fontWeight.bold,
    color: colors.onLime,
    fontVariant: ['tabular-nums'],
  },
});
