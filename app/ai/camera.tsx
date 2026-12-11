import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { ScreenContainer } from '../../components/ui/ScreenContainer';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { IconButton } from '../../components/ui/IconButton';
import { colors } from '../../constants/colors';
import { typography } from '../../constants/typography';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';
import { aiService } from '../../services/aiService';
import { CameraCapture } from '../../types';

const CAMERA_POLL_MS = 10000;

/** Backend sends UTC ISO times; show local clock time, or the raw value if unparseable. */
const formatCaptureTime = (ts: string): string => {
  const date = new Date(ts);
  return Number.isNaN(date.getTime())
    ? ts
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

const SAMPLE_LEAF_IMAGES = [
  {
    name: 'Coriander Sample',
    uri: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?w=400',
  },
  {
    name: 'Fenugreek Sample',
    uri: 'https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?w=400',
  },
  {
    name: 'Leaf Spot Sample',
    uri: 'https://images.unsplash.com/photo-1592417817098-8f3d6910a566?w=400',
  },
  {
    name: 'Healthy Foliage',
    uri: 'https://images.unsplash.com/photo-1518531933037-91b2f5f229cc?w=400',
  },
];

export default function CameraFeedScreen() {
  const router = useRouter();
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [selectedUri, setSelectedUri] = useState<string>(
    'https://images.unsplash.com/photo-1530836369250-ef72a3f5cda8?w=800'
  );
  const [analysisStatus, setAnalysisStatus] = useState<string>('');
  const [edgeCam, setEdgeCam] = useState<CameraCapture | null>(null);
  const edgeCamUri = edgeCam?.isLive ? edgeCam.imageUrl : null;
  const showingEdgeCam = edgeCamUri !== null && selectedUri === edgeCamUri;

  // Poll the ESP32-CAM's latest uploaded frame so the viewfinder shows the real greenhouse.
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const status = await aiService.getCameraStatus();
        if (active) setEdgeCam(status);
      } catch (err) {
        console.warn('Camera status unavailable:', err);
      }
    };
    load();
    const timer = setInterval(load, CAMERA_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  /**
   * Run diagnosis on an image URI and navigate to results screen
   */
  const processImageForDiagnosis = async (uri: string, filename?: string) => {
    try {
      setIsDiagnosing(true);
      setAnalysisStatus('Uploading leaf image to AI engine...');

      const diagnosis = await aiService.diagnoseImage(uri, {
        filename,
        farmId: 'farm-1',
      });

      setAnalysisStatus('Classifying leaf morphology...');
      router.push({
        pathname: '/ai/result',
        params: {
          diagnosis: JSON.stringify(diagnosis),
          sourceUri: uri,
        },
      });
    } catch (err: any) {
      console.error('Diagnosis failed:', err);
      Alert.alert(
        'Diagnosis Error',
        err?.message || 'Failed to analyze the leaf image. Please try again.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsDiagnosing(false);
      setAnalysisStatus('');
    }
  };

  /**
   * Launch device camera to snap a real leaf photo
   */
  const handleTakePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Camera Permission Required',
          'VertiFarm needs access to your camera to take leaf diagnostic photos.',
          [{ text: 'OK' }]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setSelectedUri(asset.uri);
        await processImageForDiagnosis(asset.uri, asset.fileName || 'camera_leaf.jpg');
      }
    } catch (err: any) {
      console.error('Camera launch failed:', err);
      Alert.alert('Camera Error', 'Could not open camera on this device.');
    }
  };

  /**
   * Pick an image from photo library
   */
  const handlePickFromGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Photo Library Access Required',
          'VertiFarm needs access to your photo library to select leaf images.',
          [{ text: 'OK' }]
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setSelectedUri(asset.uri);
        await processImageForDiagnosis(asset.uri, asset.fileName || 'gallery_leaf.jpg');
      }
    } catch (err: any) {
      console.error('Gallery pick failed:', err);
      Alert.alert('Gallery Error', 'Could not open photo library.');
    }
  };

  /**
   * Diagnose the current preview or trigger edge camera capture
   */
  const handleCaptureNow = async () => {
    if (selectedUri) {
      await processImageForDiagnosis(selectedUri, 'viewfinder_leaf.jpg');
    }
  };

  return (
    <ScreenContainer scroll={true} padding={true} backgroundColor={colors.ink}>
      <ScreenHeader
        title="Leaf scan"
        tone="dark"
        onBack={() => goBack('/ai-scan')}
        right={
          <IconButton
            icon="images-outline"
            variant="glass"
            onPress={handlePickFromGallery}
            disabled={isDiagnosing}
            accessibilityLabel="Choose a photo from gallery"
          />
        }
      />

      {/* Viewfinder (MOSS camera reference) */}
      <View style={styles.cameraFrame}>
        <Image
          source={{ uri: selectedUri }}
          style={styles.cameraStream}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />

        <View style={styles.onBadge}>
          <View style={styles.greenDot} />
          <Text style={styles.onText}>
            {showingEdgeCam ? `Live · ${formatCaptureTime(edgeCam?.timestamp ?? '')}` : 'AI ready'}
          </Text>
        </View>

        {/* Viewfinder Target Brackets */}
        <View style={styles.bracketArea} pointerEvents="none">
          <View style={[styles.cornerBracket, styles.topLeft]} />
          <View style={[styles.cornerBracket, styles.topRight]} />
          <View style={[styles.cornerBracket, styles.bottomLeft]} />
          <View style={[styles.cornerBracket, styles.bottomRight]} />
          <View style={styles.scanLine} />
        </View>

        <View style={styles.hintPill}>
          <Text style={styles.hintText}>Keep the leaf inside the frame</Text>
        </View>

        {/* Analyzing Overlay */}
        {isDiagnosing && (
          <View style={styles.analyzingOverlay}>
            <ActivityIndicator size="large" color={colors.lime} />
            <Text style={styles.analyzingText}>MobileNetV3 Inference</Text>
            <Text style={styles.analyzingSubtext}>{analysisStatus}</Text>
          </View>
        )}
      </View>

      {/* Quick Sample Presets */}
      <Text style={styles.sampleSectionLabel}>Sample leaves</Text>
      <View style={styles.thumbnailsRow}>
        {edgeCamUri && (
          <TouchableOpacity
            style={[styles.thumbnailWrapper, showingEdgeCam && styles.selectedThumbnail]}
            onPress={() => setSelectedUri(edgeCamUri)}
            disabled={isDiagnosing}
            accessibilityRole="button"
            accessibilityLabel={`Latest frame from ${edgeCam?.cameraId}`}
            accessibilityState={{ selected: showingEdgeCam, disabled: isDiagnosing }}
          >
            <Image source={{ uri: edgeCamUri }} style={styles.thumbnail} />
            <View style={styles.liveTag}>
              <Text style={styles.liveTagText}>LIVE</Text>
            </View>
          </TouchableOpacity>
        )}
        {SAMPLE_LEAF_IMAGES.map((sample, index) => (
          <TouchableOpacity
            key={`sample-${index}`}
            style={[
              styles.thumbnailWrapper,
              selectedUri === sample.uri && styles.selectedThumbnail,
            ]}
            onPress={() => setSelectedUri(sample.uri)}
            disabled={isDiagnosing}
            accessibilityRole="button"
            accessibilityLabel={`Sample leaf ${index + 1}`}
            accessibilityState={{ selected: selectedUri === sample.uri, disabled: isDiagnosing }}
          >
            <Image source={{ uri: sample.uri }} style={styles.thumbnail} />
          </TouchableOpacity>
        ))}
      </View>

      {/* Capture controls */}
      <View style={styles.controlsRow}>
        <View style={styles.controlItem}>
          <IconButton
            icon="image-outline"
            variant="glass"
            size={52}
            onPress={handlePickFromGallery}
            disabled={isDiagnosing}
            accessibilityLabel="Upload image"
          />
          <Text style={styles.controlLabel}>Upload</Text>
        </View>

        <View style={styles.controlItem}>
          <TouchableOpacity
            style={[styles.captureOuter, isDiagnosing && styles.captureDisabled]}
            onPress={handleCaptureNow}
            disabled={isDiagnosing}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={isDiagnosing ? 'Analyzing' : 'Diagnose leaf in viewfinder'}
            accessibilityState={{ disabled: isDiagnosing, busy: isDiagnosing }}
          >
            <View style={styles.captureInner}>
              {isDiagnosing ? (
                <ActivityIndicator color={colors.onLime} />
              ) : (
                <Ionicons name="scan" size={28} color={colors.onLime} />
              )}
            </View>
          </TouchableOpacity>
          <Text style={styles.controlLabelStrong}>{isDiagnosing ? 'Analyzing…' : 'Diagnose'}</Text>
        </View>

        <View style={styles.controlItem}>
          <IconButton
            icon="camera-outline"
            variant="glass"
            size={52}
            onPress={handleTakePhoto}
            disabled={isDiagnosing}
            accessibilityLabel="Take photo"
          />
          <Text style={styles.controlLabel}>Camera</Text>
        </View>
      </View>
    </ScreenContainer>
  );
}

const BRACKET = 34;

const styles = StyleSheet.create({
  cameraFrame: {
    width: '100%',
    height: 420,
    borderRadius: radii.sheet,
    overflow: 'hidden',
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
    backgroundColor: colors.primaryDark,
  },
  cameraStream: {
    width: '100%',
    height: '100%',
  },
  onBadge: {
    position: 'absolute',
    top: spacing.lg,
    left: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.scrim,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    borderRadius: radii.pill,
    gap: 6,
  },
  greenDot: {
    width: 7,
    height: 7,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
  },
  onText: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textInverse,
  },
  bracketArea: {
    position: 'absolute',
    top: 72,
    bottom: 80,
    left: spacing.huge,
    right: spacing.huge,
    justifyContent: 'center',
  },
  cornerBracket: {
    position: 'absolute',
    width: BRACKET,
    height: BRACKET,
    borderColor: colors.lime,
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: radii.xxl,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: radii.xxl,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: radii.xxl,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: radii.xxl,
  },
  scanLine: {
    height: 2,
    marginHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    opacity: 0.85,
  },
  hintPill: {
    position: 'absolute',
    bottom: spacing.lg,
    alignSelf: 'center',
    backgroundColor: colors.scrim,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
  },
  hintText: {
    fontSize: typography.fontSize.caption,
    color: colors.textInverse,
    fontWeight: typography.fontWeight.medium,
  },
  analyzingOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.scrim,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.md,
  },
  analyzingText: {
    marginTop: spacing.md,
    color: colors.textInverse,
    fontSize: typography.fontSize.bodyLarge,
    fontWeight: typography.fontWeight.bold,
  },
  analyzingSubtext: {
    marginTop: spacing.xs,
    color: colors.lime,
    fontSize: typography.fontSize.caption,
    textAlign: 'center',
  },
  sampleSectionLabel: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.semibold,
    color: colors.navInactive,
    textTransform: 'uppercase',
    letterSpacing: typography.letterSpacing.wide,
    marginBottom: spacing.sm,
  },
  thumbnailsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.xxl,
  },
  thumbnailWrapper: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: radii.lg,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: colors.glass,
  },
  selectedThumbnail: {
    borderColor: colors.lime,
  },
  liveTag: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    backgroundColor: colors.lime,
    borderRadius: radii.pill,
    paddingHorizontal: spacing.xs,
  },
  liveTagText: {
    fontSize: typography.fontSize.eyebrow,
    fontWeight: typography.fontWeight.bold,
    color: colors.onLime,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    marginBottom: spacing.xxl,
  },
  controlItem: {
    alignItems: 'center',
    gap: spacing.sm,
    minWidth: 72,
  },
  controlLabel: {
    fontSize: typography.fontSize.caption,
    color: colors.navInactive,
  },
  controlLabelStrong: {
    fontSize: typography.fontSize.caption,
    fontWeight: typography.fontWeight.semibold,
    color: colors.lime,
  },
  captureOuter: {
    width: 84,
    height: 84,
    marginTop: -16,
    borderRadius: radii.pill,
    borderWidth: 3,
    borderColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  captureDisabled: {
    opacity: 0.6,
  },
  captureInner: {
    width: 68,
    height: 68,
    borderRadius: radii.pill,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
