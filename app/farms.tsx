import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { IconButton } from '../components/ui/IconButton';
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';
import { spacing } from '../constants/spacing';
import { radii } from '../constants/radii';
import { farmService } from '../services/farmService';
import { Farm } from '../types';

export default function FarmsScreen() {
  const router = useRouter();
  const [farms, setFarms] = useState<Farm[]>([]);

  useEffect(() => {
    farmService.getFarms().then(setFarms);
  }, []);

  const handleAddFarm = () => {
    Alert.alert(
      'Add New Farm Facility',
      'Enter new greenhouse details or connect an STM32 controller.',
      [{ text: 'Dismiss' }, { text: 'Configure', onPress: () => {} }]
    );
  };

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader
        title="My Farms"
        onBack={() => goBack('/more')}
        right={
          <IconButton
            icon="add"
            onPress={handleAddFarm}
            accessibilityLabel="Add farm"
            variant="lime"
          />
        }
      />

      {/* Farms List */}
      <View style={styles.farmsList}>
        {farms.map((farm) => (
          <Card
            key={farm.id}
            variant="default"
            padding="medium"
            onPress={() => router.replace('/(tabs)')}
            accessibilityLabel={farm.name}
          >
            <View style={styles.farmTopRow}>
              {farm.imageUrl ? (
                <Image source={{ uri: farm.imageUrl }} style={styles.farmThumb} />
              ) : (
                <View style={styles.farmIconDisc}>
                  <Ionicons name="leaf" size={spacing.iconSizeSmall} color={colors.primary} />
                </View>
              )}

              <View style={styles.farmTitleGroup}>
                <Text style={styles.farmName} numberOfLines={1}>{farm.name}</Text>
                <Text style={styles.farmLocation} numberOfLines={1}>{farm.location}</Text>
              </View>

              <Badge
                status={farm.isActive ? 'healthy' : 'offline'}
                label={farm.isActive ? 'Active' : 'Inactive'}
                variant="subtle"
              />
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
                style={styles.chevron}
              />
            </View>

            <View style={styles.farmDivider} />

            <View style={styles.farmStatsRow}>
              <View style={styles.statItem}>
                <Text style={styles.statNumber}>{farm.sensorCount}</Text>
                <Text style={styles.statLabel}>Sensors</Text>
              </View>

              <View style={styles.statDivider} />

              <View style={styles.statItem}>
                <Text style={styles.statNumber}>{farm.zoneCount}</Text>
                <Text style={styles.statLabel}>Zones</Text>
              </View>
            </View>
          </Card>
        ))}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  farmsList: {
    marginTop: spacing.xs,
    gap: spacing.listItemGap,
    paddingBottom: spacing.xxl,
  },
  farmTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  farmThumb: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.lg,
    backgroundColor: colors.surfaceSubtle,
    marginRight: spacing.md,
  },
  farmIconDisc: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.pill,
    backgroundColor: colors.limeSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.md,
  },
  farmTitleGroup: {
    flex: 1,
    marginRight: spacing.sm,
  },
  farmName: {
    fontSize: typography.fontSize.cardTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.textPrimary,
    marginBottom: spacing.xs / 2,
  },
  farmLocation: {
    fontSize: typography.fontSize.label,
    color: colors.textSecondary,
  },
  chevron: {
    marginLeft: spacing.sm,
  },
  farmDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
    marginVertical: spacing.md,
  },
  farmStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.xs,
  },
  statNumber: {
    fontSize: typography.fontSize.navTitle,
    fontWeight: typography.fontWeight.bold,
    color: colors.textPrimary,
  },
  statLabel: {
    fontSize: typography.fontSize.label,
    color: colors.textSecondary,
  },
  statDivider: {
    width: 1,
    height: spacing.md + 2,
    backgroundColor: colors.divider,
    marginHorizontal: spacing.lg,
  },
});
