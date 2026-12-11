import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { goBack } from '../utils/navigation';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '../components/ui/ScreenContainer';
import { Card } from '../components/ui/Card';
import { ScreenHeader } from '../components/ui/ScreenHeader';
import { colors } from '../constants/colors';
import { typography } from '../constants/typography';
import { spacing } from '../constants/spacing';
import { radii } from '../constants/radii';
import { aiService } from '../services/aiService';
import { RecommendationItem } from '../types';

export default function RecommendationsScreen() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'forYou' | 'general'>('forYou');
  const [items, setItems] = useState<RecommendationItem[]>([]);

  useEffect(() => {
    aiService.getRecommendations(activeTab).then(setItems);
  }, [activeTab]);

  const getCategoryIcon = (category: RecommendationItem['category']) => {
    switch (category) {
      case 'irrigation':
        return <Ionicons name="sunny" size={spacing.iconSizeSmall} color={colors.metrics.light} />;
      case 'ph':
        return <Ionicons name="flask" size={spacing.iconSizeSmall} color={colors.metrics.ph} />;
      case 'nutrition':
        return <Ionicons name="speedometer" size={spacing.iconSizeSmall} color={colors.metrics.tds} />;
      case 'environment':
        return <Ionicons name="globe" size={spacing.iconSizeSmall} color={colors.metrics.humidity} />;
      default:
        return <Ionicons name="bulb" size={spacing.iconSizeSmall} color={colors.primary} />;
    }
  };

  const getCategoryBg = (category: RecommendationItem['category']) => {
    switch (category) {
      case 'irrigation':
        return colors.metricsSurface.light;
      case 'ph':
        return colors.metricsSurface.ph;
      case 'nutrition':
        return colors.metricsSurface.tds;
      case 'environment':
        return colors.metricsSurface.humidity;
      default:
        return colors.limeSoft;
    }
  };

  return (
    <ScreenContainer scroll={true} padding={true}>
      <ScreenHeader title="Recommendations" onBack={() => goBack('/more')} />

      {/* Tab Switcher Pills (For You / General) */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabPill, activeTab === 'forYou' && styles.tabPillActive]}
          onPress={() => setActiveTab('forYou')}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ selected: activeTab === 'forYou' }}
        >
          <Text style={[styles.tabText, activeTab === 'forYou' && styles.tabTextActive]}>
            For You
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabPill, activeTab === 'general' && styles.tabPillActive]}
          onPress={() => setActiveTab('general')}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ selected: activeTab === 'general' }}
        >
          <Text style={[styles.tabText, activeTab === 'general' && styles.tabTextActive]}>
            General
          </Text>
        </TouchableOpacity>
      </View>

      {/* Recommendation Cards List */}
      <View style={styles.recommendationsList}>
        {items.map((item) => (
          <TouchableOpacity
            key={item.id}
            onPress={() => {
              if (item.actionableLink) {
                router.push(item.actionableLink);
              }
            }}
            activeOpacity={0.7}
          >
            <Card>
              <View style={styles.recRow}>
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: getCategoryBg(item.category) },
                  ]}
                >
                  {getCategoryIcon(item.category)}
                </View>

                <View style={styles.textGroup}>
                  <Text style={styles.recTitle}>{item.title}</Text>
                  <Text style={styles.recDesc}>{item.description}</Text>
                </View>

                <Ionicons name="chevron-forward" size={spacing.lg} color={colors.textMuted} />
              </View>
            </Card>
          </TouchableOpacity>
        ))}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  tabsRow: {
    flexDirection: 'row',
    padding: spacing.xs,
    borderRadius: radii.pill,
    backgroundColor: colors.backgroundSecondary,
    marginBottom: spacing.sectionGap,
  },
  tabPill: {
    flex: 1,
    minHeight: spacing.iconButton,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
  },
  tabPillActive: {
    backgroundColor: colors.lime,
  },
  tabText: {
    fontSize: typography.fontSize.label,
    fontWeight: typography.fontWeight.medium,
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.onLime,
    fontWeight: typography.fontWeight.semibold,
  },
  recommendationsList: {
    gap: spacing.listItemGap,
    paddingBottom: spacing.xxl,
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconCircle: {
    width: spacing.massive,
    height: spacing.massive,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textGroup: {
    flex: 1,
    gap: spacing.xs,
  },
  recTitle: {
    fontSize: typography.fontSize.cardTitle,
    fontWeight: typography.fontWeight.semibold,
    color: colors.primary,
  },
  recDesc: {
    fontSize: typography.fontSize.body,
    color: colors.textSecondary,
    lineHeight: typography.fontSize.body * typography.lineHeight.normal,
  },
});
