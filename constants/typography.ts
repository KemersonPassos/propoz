import { Platform, TextStyle } from 'react-native';

export const FONT_DISPLAY = Platform.select({
  web: "'Bricolage Grotesque', 'DM Sans', system-ui, -apple-system, sans-serif",
  default: undefined,
});

export const FONT_SANS = Platform.select({
  web: "'DM Sans', system-ui, -apple-system, sans-serif",
  default: undefined,
});

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ['tabular-nums'],
  ...(Platform.OS === 'web'
    ? ({ fontVariantNumeric: 'tabular-nums', fontFamily: FONT_SANS } as any)
    : {}),
};

export const T = {
  display: {
    fontSize: 28,
    fontWeight: '800' as const,
    letterSpacing: -0.6,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  h1: {
    fontSize: 22,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  h2: {
    fontSize: 18,
    fontWeight: '700' as const,
    letterSpacing: -0.25,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700' as const,
    letterSpacing: -0.15,
    ...(FONT_SANS ? { fontFamily: FONT_SANS } : {}),
  },
  body: {
    fontSize: 14,
    fontWeight: '500' as const,
    lineHeight: 20,
    ...(FONT_SANS ? { fontFamily: FONT_SANS } : {}),
  },
  caption: {
    fontSize: 12,
    fontWeight: '500' as const,
    lineHeight: 17,
    ...(FONT_SANS ? { fontFamily: FONT_SANS } : {}),
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
    textTransform: 'uppercase' as const,
    ...(FONT_SANS ? { fontFamily: FONT_SANS } : {}),
  },
  money: {
    fontWeight: '700' as const,
    ...TABULAR_NUMS,
  },
  moneyLg: {
    fontSize: 22,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
    ...TABULAR_NUMS,
  },
  moneyHero: {
    fontSize: 26,
    fontWeight: '800' as const,
    letterSpacing: -0.6,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
    ...TABULAR_NUMS,
  },
} as const;
