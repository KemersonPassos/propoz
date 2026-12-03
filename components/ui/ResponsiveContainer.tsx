import React from 'react';
import { StyleProp, useWindowDimensions, View, ViewStyle } from 'react-native';

interface ResponsiveContainerProps {
  children: React.ReactNode;
  maxWidth?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Enquadra o conteúdo automaticamente em telas largas (Web / Tablet),
 * mantendo 100% da largura em smartphones.
 */
export default function ResponsiveContainer({
  children,
  maxWidth = 780,
  style,
}: ResponsiveContainerProps) {
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  return (
    <View
      style={[
        { width: '100%' },
        isWide && { maxWidth, alignSelf: 'center' },
        style,
      ]}
    >
      {children}
    </View>
  );
}
