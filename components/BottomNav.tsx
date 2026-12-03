import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { C, SHADOWS } from '../constants/colors';
import { FONT_SANS } from '../constants/typography';

type TabId = 'home' | 'proposals' | 'services' | 'profile';

const TABS: {
  id: TabId;
  label: string;
  route: string;
  icon: React.ComponentProps<typeof Feather>['name'];
}[] = [
  { id: 'home', label: 'Início', route: '/home', icon: 'home' },
  { id: 'proposals', label: 'Propostas', route: '/proposals', icon: 'file-text' },
  { id: 'services', label: 'Serviços', route: '/services', icon: 'grid' },
  { id: 'profile', label: 'Perfil', route: '/profile', icon: 'user' },
];

interface BottomNavProps {
  active: TabId;
}

export default function BottomNav({ active }: BottomNavProps) {
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  return (
    <View style={[s.wrapper, isWide && s.wrapperWide]}>
      <View style={[s.bar, isWide && s.barWide]}>
        {TABS.map((tab) => {
          const isActive = tab.id === active;
          return (
            <TouchableOpacity
              key={tab.id}
              style={s.tab}
              activeOpacity={0.75}
              onPress={() => {
                if (!isActive) {
                  if (Platform.OS !== 'web') {
                    Haptics.selectionAsync().catch(() => {});
                  }
                  router.replace(tab.route as any);
                }
              }}
            >
              <View style={[s.iconPill, isActive && s.iconPillActive]}>
                <Feather
                  name={tab.icon}
                  size={20}
                  color={isActive ? C.blue : C.subtle}
                />
              </View>
              <Text style={[s.label, isActive && s.labelActive]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrapper: {
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.borderSubtle,
    ...SHADOWS.floating,
  },
  wrapperWide: {
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    paddingHorizontal: 16,
    paddingBottom: 14,
    paddingTop: 4,
    ...(Platform.OS === 'web' ? ({ boxShadow: 'none' } as any) : { elevation: 0, shadowOpacity: 0 }),
  },
  bar: {
    flexDirection: 'row',
    backgroundColor: C.white,
    paddingTop: 8,
    paddingBottom: Platform.OS === 'ios' ? 26 : 12,
    paddingHorizontal: 8,
  },
  barWide: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    paddingTop: 8,
    paddingBottom: 8,
    ...SHADOWS.card,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  iconPill: {
    paddingHorizontal: 16,
    paddingVertical: 5,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPillActive: {
    backgroundColor: C.blueBg,
  },
  label: {
    fontSize: 11,
    color: C.subtle,
    marginTop: 3,
    fontWeight: '600',
    ...(FONT_SANS ? { fontFamily: FONT_SANS } : {}),
  },
  labelActive: {
    color: C.blue,
    fontWeight: '700',
  },
});
