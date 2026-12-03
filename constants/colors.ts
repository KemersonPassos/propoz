import { Platform } from 'react-native';

/**
 * Propoz App — Design Tokens centralizados.
 * Cada tela importa `C` e `SHADOWS` deste arquivo ao invés de redeclarar.
 */
export const C = {
  // ── Primary & Navy Executive ──
  blue:         '#1A56DB',
  blueDark:     '#1344B0',
  blueDk:       '#1344B0',
  blueLt:       '#93C5FD',
  blueSoft:     '#DBEAFE',
  blueBorder:   '#BFDBFE',
  blueA12:      'rgba(255,255,255,0.12)',
  blueA15:      'rgba(255,255,255,0.15)',
  blueA20:      'rgba(255,255,255,0.20)',
  blueA65:      'rgba(255,255,255,0.72)',
  blueBg:       '#EFF6FF',
  blueText:     '#1e3a8a',
  blueLink:     '#3b82f6',
  navy:         '#0D1626',
  navyMid:      '#13347A',
  navyCard:     '#162847',
  dark:         '#0D1626',
  glassFill:    'rgba(255,255,255,0.10)',
  glassBorder:  'rgba(255,255,255,0.18)',

  // ── Orange ──
  orange:       '#EA580C',
  orangeBg:     '#FFF7ED',
  orangeBdr:    '#FED7AA',
  orangeTitle:  '#9a3412',
  orangeSub:    '#c2410c',

  // ── Green ──
  green:        '#16a34a',
  greenBg:      '#F0FDF4',
  greenText:    '#166534',
  greenBdr:     '#86EFAC',
  greenBorder:  '#A7F3D0',
  greenValue:   '#15803D',
  greenDk:      '#15803D',
  greenWa:      '#25D366',

  // ── Red ──
  redBg:        '#FEF2F2',
  redText:      '#DC2626',
  redBorder:    '#FECACA',

  // ── Gray ──
  grayBg:       '#F1F5F9',
  grayText:     '#64748b',

  // ── Neutrals (Cool Porcelain Canvas) ──
  ink:          '#1e293b',
  inkDark:      '#0D1626',
  slate:        '#475569',
  muted:        '#64748b',
  subtle:       '#94a3b8',
  border:       '#F1F5F9',
  borderLight:  '#F1F5F9',
  borderSubtle: '#E8EEF5',
  borderDark:   '#E2E8F0',
  surface:      '#F8FAFC',
  white:        '#ffffff',
  canvas:       '#F4F7FB',
  bgLight:      '#F4F7FB',
} as const;

export const SHADOWS = {
  card: Platform.select({
    web: { boxShadow: '0 4px 20px rgba(13, 22, 38, 0.05)' } as any,
    ios: {
      shadowColor: '#0D1626',
      shadowOpacity: 0.06,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
    },
    default: { elevation: 2 },
  }),
  cardSubtle: Platform.select({
    web: { boxShadow: '0 2px 10px rgba(13, 22, 38, 0.035)' } as any,
    ios: {
      shadowColor: '#0D1626',
      shadowOpacity: 0.04,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
    },
    default: { elevation: 1 },
  }),
  floating: Platform.select({
    web: { boxShadow: '0 -6px 24px rgba(13, 22, 38, 0.08)' } as any,
    ios: {
      shadowColor: '#0D1626',
      shadowOpacity: 0.09,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: -4 },
    },
    default: { elevation: 8 },
  }),
  primaryBtn: Platform.select({
    web: { boxShadow: '0 8px 22px rgba(26, 86, 219, 0.24)' } as any,
    ios: {
      shadowColor: '#1A56DB',
      shadowOpacity: 0.28,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    default: { elevation: 4 },
  }),
  greenBtn: Platform.select({
    web: { boxShadow: '0 8px 22px rgba(22, 163, 74, 0.26)' } as any,
    ios: {
      shadowColor: '#16a34a',
      shadowOpacity: 0.28,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    default: { elevation: 4 },
  }),
  navyCard: Platform.select({
    web: { boxShadow: '0 10px 28px rgba(13, 22, 38, 0.16)' } as any,
    ios: {
      shadowColor: '#0D1626',
      shadowOpacity: 0.16,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
    },
    default: { elevation: 5 },
  }),
};
