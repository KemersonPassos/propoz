import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CategoryVectorIcon } from '../../components/ui/Icons';
import PremiumHeader from '../../components/ui/PremiumHeader';
import ResponsiveContainer from '../../components/ui/ResponsiveContainer';
import { C, SHADOWS } from '../../constants/colors';
import { FONT_DISPLAY } from '../../constants/typography';
import { AppCategoryConfig, DEFAULT_APP_CONFIG, fetchAppConfig } from '../../lib/appConfig';

export default function OnboardingAreas() {
  const [areas, setAreas] = useState<AppCategoryConfig[]>(
    DEFAULT_APP_CONFIG.categories.filter((c) => c.active)
  );
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    fetchAppConfig().then((cfg) => {
      const activeCats = cfg.categories.filter((c) => c.active);
      if (activeCats.length > 0) setAreas(activeCats);
    });
  }, []);

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.canvas }}>
      <PremiumHeader radius={28} maxWidth={620} style={{ paddingBottom: 24 }}>
        <View style={s.progressTrack}>
          <View style={[s.progressFill, { width: '50%' }]} />
        </View>
        <Text style={s.stepText}>Passo 1 de 2</Text>
        <Text style={s.title}>Qual é sua área?</Text>
        <Text style={s.subtitle}>Selecione uma ou mais áreas para carregar seus serviços iniciais</Text>
      </PremiumHeader>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer maxWidth={620}>
          {areas.map((item) => {
            const isSel = selected.includes(item.id);
            return (
              <TouchableOpacity
                key={item.id}
                style={[s.option, isSel && s.optionSelected]}
                onPress={() => toggle(item.id)}
                activeOpacity={0.82}
              >
                <View style={[s.iconBg, isSel && { backgroundColor: C.blue }]}>
                  <CategoryVectorIcon
                    categoryOrIcon={item.id || item.icon}
                    serviceName={item.title}
                    size={20}
                    color={isSel ? C.white : C.blue}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.optionTitle, isSel && { color: C.blueText }]}>{item.title}</Text>
                  <Text style={[s.optionDesc, isSel && { color: C.blueLink }]}>{item.desc}</Text>
                </View>
                <View style={[s.checkCircle, !isSel && s.checkCircleIdle]}>
                  {isSel && (
                    <Svg width={12} height={12} viewBox="0 0 12 12" fill="none">
                      <Path
                        d="M2,6 5,9 10,3"
                        stroke="#fff"
                        strokeWidth={2.2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </ResponsiveContainer>
      </ScrollView>

      <View style={s.footer}>
        <ResponsiveContainer maxWidth={620}>
          <TouchableOpacity
            style={[s.btnPrimary, selected.length === 0 && { opacity: 0.45 }]}
            disabled={selected.length === 0}
            activeOpacity={0.85}
            onPress={() =>
              router.push({
                pathname: '/onboarding/setup-services',
                params: { areas: selected.join(',') },
              } as any)
            }
          >
            <Text style={s.btnText}>
              Continuar com {selected.length} {selected.length === 1 ? 'área' : 'áreas'}
            </Text>
          </TouchableOpacity>
        </ResponsiveContainer>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  progressTrack: {
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginBottom: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
    backgroundColor: '#60A5FA',
  },
  stepText: {
    color: C.blueLt,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  title: {
    color: C.white,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.4,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  subtitle: { color: C.blueA65, fontSize: 14, marginTop: 6, lineHeight: 20 },
  content: { padding: 20, paddingBottom: 32 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: C.borderSubtle,
    backgroundColor: C.white,
    marginBottom: 12,
    gap: 14,
    ...SHADOWS.card,
  },
  optionSelected: { borderColor: C.blue, backgroundColor: C.blueBg },
  iconBg: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: C.blueBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  optionTitle: { fontSize: 16, fontWeight: '700', color: C.ink },
  optionDesc: { fontSize: 12, color: C.muted, marginTop: 2, lineHeight: 17 },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.blue,
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkCircleIdle: {
    backgroundColor: C.surface,
    borderWidth: 1.5,
    borderColor: C.borderDark,
  },
  footer: {
    padding: 20,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.borderSubtle,
    ...SHADOWS.floating,
  },
  btnPrimary: {
    backgroundColor: C.blue,
    padding: 17,
    borderRadius: 16,
    alignItems: 'center',
    ...SHADOWS.primaryBtn,
  },
  btnText: { color: C.white, fontSize: 16, fontWeight: '700' },
});
