import React, { useId } from 'react';
import {
  Platform,
  StatusBar,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { C } from '../../constants/colors';

interface PremiumHeaderProps {
  children: React.ReactNode;
  radius?: number;
  maxWidth?: number;
  style?: StyleProp<ViewStyle>;
  innerStyle?: StyleProp<ViewStyle>;
  paddingTopExtra?: number;
  includeStatusBar?: boolean;
}

/**
 * Cabeçalho atmosférico oficial Propoz (Executive Navy -> Royal Blue)
 * com brilho radial sutil, curvatura inferior padronizada e enquadramento Web.
 */
export default function PremiumHeader({
  children,
  radius = 28,
  maxWidth = 780,
  style,
  innerStyle,
  paddingTopExtra = 0,
  includeStatusBar = true,
}: PremiumHeaderProps) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gradId = `propoz_hdr_grad_${safeId}`;
  const glowId = `propoz_hdr_glow_${safeId}`;

  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  return (
    <View
      style={[
        s.outer,
        {
          borderBottomLeftRadius: radius,
          borderBottomRightRadius: radius,
          paddingTop: (Platform.OS === 'ios' ? 58 : 42) + paddingTopExtra,
        },
        style,
      ]}
    >
      {includeStatusBar && <StatusBar barStyle="light-content" />}

      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        preserveAspectRatio="none"
        pointerEvents="none"
      >
        <Defs>
          <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor={C.navy} stopOpacity="1" />
            <Stop offset="55%" stopColor={C.navyMid} stopOpacity="1" />
            <Stop offset="100%" stopColor={C.blue} stopOpacity="1" />
          </LinearGradient>
          <RadialGradient id={glowId} cx="88%" cy="15%" rx="55%" ry="75%">
            <Stop offset="0%" stopColor="#60A5FA" stopOpacity="0.22" />
            <Stop offset="100%" stopColor="#60A5FA" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${gradId})`} />
        <Circle cx="88%" cy="15%" r="55%" fill={`url(#${glowId})`} />
      </Svg>

      <View
        style={[
          s.inner,
          isWide && { maxWidth, alignSelf: 'center' },
          innerStyle,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  outer: {
    backgroundColor: C.navy,
    overflow: 'hidden',
    paddingHorizontal: 20,
    paddingBottom: 22,
    position: 'relative',
  },
  inner: {
    width: '100%',
    zIndex: 2,
  },
});
