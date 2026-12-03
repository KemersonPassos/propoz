import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { C } from '../../constants/colors';

export interface StatusMeta {
  key: 'green' | 'blue' | 'orange' | 'red' | 'gray';
  label: string;
  bg: string;
  text: string;
  dot: string;
  stripe: string;
  iconBg: string;
  iconColor: string;
}

export function getStatusMeta(status?: string): StatusMeta {
  switch (status) {
    case 'fechada':
      return {
        key: 'green',
        label: 'Aprovada',
        bg: C.greenBg,
        text: C.greenText,
        dot: C.green,
        stripe: C.green,
        iconBg: C.greenBg,
        iconColor: C.green,
      };
    case 'visualizada':
      return {
        key: 'blue',
        label: 'Visualizada',
        bg: C.blueBg,
        text: C.blueText,
        dot: C.blue,
        stripe: C.blue,
        iconBg: C.blueBg,
        iconColor: C.blue,
      };
    case 'aguardando':
      return {
        key: 'orange',
        label: 'Aguardando',
        bg: C.orangeBg,
        text: C.orangeTitle,
        dot: C.orange,
        stripe: C.orange,
        iconBg: C.orangeBg,
        iconColor: C.orange,
      };
    case 'recusada':
      return {
        key: 'red',
        label: 'Recusada',
        bg: C.redBg,
        text: C.redText,
        dot: C.redText,
        stripe: C.redText,
        iconBg: C.redBg,
        iconColor: C.redText,
      };
    default:
      return {
        key: 'gray',
        label: 'Enviada',
        bg: C.grayBg,
        text: C.slate,
        dot: C.subtle,
        stripe: '#94A3B8',
        iconBg: C.surface,
        iconColor: C.muted,
      };
  }
}

interface StatusBadgeProps {
  status?: string;
  compact?: boolean;
  uppercase?: boolean;
}

export default function StatusBadge({
  status,
  compact = false,
  uppercase = false,
}: StatusBadgeProps) {
  const meta = getStatusMeta(status);

  return (
    <View style={[s.badge, compact && s.badgeCompact, { backgroundColor: meta.bg }]}>
      <View style={[s.dot, { backgroundColor: meta.dot }]} />
      <Text
        style={[
          s.text,
          compact && s.textCompact,
          { color: meta.text },
          uppercase && s.textUpper,
        ]}
      >
        {meta.label}
      </Text>
    </View>
  );
}

const s = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 999,
  },
  badgeCompact: {
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontSize: 11,
    fontWeight: '700',
  },
  textCompact: {
    fontSize: 10,
  },
  textUpper: {
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
});
