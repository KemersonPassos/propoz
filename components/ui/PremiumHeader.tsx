import React, { useId, useState } from 'react';
import {
  Platform,
  StatusBar,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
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
  const insets = useSafeAreaInsets();
  // Celulares com notch/edge-to-edge têm status bar maior que os 42px fixos de antes;
  // usamos a área segura real para o título não colar no relógio.
  const basePaddingTop = Platform.OS === 'web' ? 42 : Math.max(insets.top + 18, 42);
  const isWide = width >= 768;

  // O Svg com width/height em "100%" dentro de absoluteFill não acompanha o layout
  // real do cabeçalho no Android (nova arquitetura): o degradê era pintado só numa
  // faixa no topo e o resto ficava com o navy chapado do fundo, criando um corte seco.
  // Medimos o container e desenhamos com dimensões numéricas.
  const [size, setSize] = useState({ w: 0, h: 0 });

  return (
    <View
      style={[
        s.outer,
        {
          borderBottomLeftRadius: radius,
          borderBottomRightRadius: radius,
          paddingTop: basePaddingTop + paddingTopExtra,
        },
        style,
      ]}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        if (w !== size.w || h !== size.h) setSize({ w, h });
      }}
    >
      {includeStatusBar && <StatusBar barStyle="light-content" />}

      {size.w > 0 && size.h > 0 && (
        <Svg
          style={StyleSheet.absoluteFill}
          width={size.w}
          height={size.h}
          viewBox={`0 0 ${size.w} ${size.h}`}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient
              id={gradId}
              gradientUnits="userSpaceOnUse"
              x1={0}
              y1={0}
              x2={size.w}
              y2={size.h}
            >
              <Stop offset="0" stopColor={C.navy} stopOpacity="1" />
              <Stop offset="0.55" stopColor={C.navyMid} stopOpacity="1" />
              <Stop offset="1" stopColor={C.blue} stopOpacity="1" />
            </LinearGradient>
            <RadialGradient
              id={glowId}
              gradientUnits="userSpaceOnUse"
              cx={size.w * 0.88}
              cy={size.h * 0.15}
              r={Math.max(size.w, size.h) * 0.55}
            >
              <Stop offset="0" stopColor="#60A5FA" stopOpacity="0.22" />
              <Stop offset="1" stopColor="#60A5FA" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect x={0} y={0} width={size.w} height={size.h} fill={`url(#${gradId})`} />
          <Rect x={0} y={0} width={size.w} height={size.h} fill={`url(#${glowId})`} />
        </Svg>
      )}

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
