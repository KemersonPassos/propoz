import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { C, SHADOWS } from '../../constants/colors';

interface SkeletonBoxProps {
  width?: number | string;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function SkeletonBox({
  width = '100%',
  height = 14,
  borderRadius = 8,
  style,
}: SkeletonBoxProps) {
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width: width as any,
          height,
          borderRadius,
          backgroundColor: '#E2E8F0',
          opacity,
        },
        style,
      ]}
    />
  );
}

export function ProposalListSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View style={{ gap: 10, paddingVertical: 4 }}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={s.card}>
          <SkeletonBox width={38} height={38} borderRadius={11} />
          <View style={{ flex: 1, gap: 7 }}>
            <SkeletonBox width="62%" height={14} borderRadius={6} />
            <SkeletonBox width="42%" height={11} borderRadius={6} />
          </View>
          <SkeletonBox width={72} height={24} borderRadius={999} />
        </View>
      ))}
    </View>
  );
}

export function CatalogListSkeleton({ groups = 2 }: { groups?: number }) {
  return (
    <View style={{ gap: 16, paddingTop: 6 }}>
      {Array.from({ length: groups }).map((_, gIdx) => (
        <View key={gIdx} style={{ gap: 8 }}>
          <SkeletonBox width={90} height={11} borderRadius={5} />
          <View style={s.groupCard}>
            {[0, 1, 2].map((rIdx) => (
              <View key={rIdx} style={[s.row, rIdx === 2 && { borderBottomWidth: 0 }]}>
                <SkeletonBox width={36} height={36} borderRadius={10} />
                <View style={{ flex: 1, gap: 6 }}>
                  <SkeletonBox width="58%" height={13} borderRadius={6} />
                  <SkeletonBox width="36%" height={10} borderRadius={6} />
                </View>
                <SkeletonBox width={56} height={14} borderRadius={6} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    ...SHADOWS.cardSubtle,
  },
  groupCard: {
    borderRadius: 16,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    paddingHorizontal: 14,
    ...SHADOWS.cardSubtle,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
});
