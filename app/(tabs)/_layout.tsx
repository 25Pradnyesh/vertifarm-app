import React, { ComponentProps } from 'react';
import { Tabs } from 'expo-router';
import { View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../constants/colors';
import { spacing } from '../../constants/spacing';
import { radii } from '../../constants/radii';

type IconName = ComponentProps<typeof Ionicons>['name'];

function TabIcon({ focused, icon, activeIcon }: { focused: boolean; icon: IconName; activeIcon: IconName }) {
  return (
    <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
      <Ionicons
        name={focused ? activeIcon : icon}
        size={21}
        color={focused ? colors.onLime : colors.navInactive}
      />
    </View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarShowLabel: false,
        tabBarActiveTintColor: colors.navActive,
        tabBarInactiveTintColor: colors.navInactive,
        tabBarStyle: {
          position: 'absolute',
          left: spacing.screenPadding,
          right: spacing.screenPadding,
          bottom: Math.max(insets.bottom, spacing.lg),
          height: spacing.tabBarHeight,
          paddingTop: 0,
          paddingBottom: 0,
          borderRadius: radii.pill,
          backgroundColor: colors.navBackground,
          borderTopWidth: 0,
          elevation: 12,
          shadowColor: colors.shadowColor,
          shadowOffset: { width: 0, height: 10 },
          shadowOpacity: 0.22,
          shadowRadius: 24,
        },
        tabBarItemStyle: {
          height: spacing.tabBarHeight,
          alignItems: 'center',
          justifyContent: 'center',
        },
        tabBarIconStyle: {
          width: spacing.iconButton + spacing.sm,
          height: spacing.iconButton,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarAccessibilityLabel: 'Home',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon="home-outline" activeIcon="home" />,
        }}
      />
      <Tabs.Screen
        name="analytics"
        options={{
          title: 'Analytics',
          tabBarAccessibilityLabel: 'Analytics',
          tabBarIcon: ({ focused }) => (
            <TabIcon focused={focused} icon="stats-chart-outline" activeIcon="stats-chart" />
          ),
        }}
      />
      <Tabs.Screen
        name="ai-scan"
        options={{
          title: 'AI Scan',
          tabBarAccessibilityLabel: 'AI Scan',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon="scan-outline" activeIcon="scan" />,
        }}
      />
      <Tabs.Screen
        name="alerts"
        options={{
          title: 'Alerts',
          tabBarAccessibilityLabel: 'Alerts',
          tabBarIcon: ({ focused }) => (
            <TabIcon focused={focused} icon="notifications-outline" activeIcon="notifications" />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarAccessibilityLabel: 'More',
          tabBarIcon: ({ focused }) => <TabIcon focused={focused} icon="grid-outline" activeIcon="grid" />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconWrap: {
    width: spacing.iconButton + spacing.sm,
    height: spacing.iconButton,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    backgroundColor: colors.lime,
  },
});
