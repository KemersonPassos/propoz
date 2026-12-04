import { useRouter } from 'expo-router';
import React from 'react';
import {
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { AppIcon } from '../components/ui/Icons';
import PremiumHeader from '../components/ui/PremiumHeader';
import ResponsiveContainer from '../components/ui/ResponsiveContainer';
import { C, SHADOWS } from '../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../constants/typography';
import {
  AppGlobalConfig,
  DEFAULT_APP_CONFIG,
  fetchAppConfig,
  formatBRLPrice,
} from '../lib/appConfig';
import { isProActive, normalizeWhatsappPhone } from '../lib/helpers';
import { supabase } from '../lib/supabase';

export default function ProactiveUpgradeScreen() {
  const router = useRouter();
  const [userPlan, setUserPlan] = React.useState('free');
  const [appConfig, setAppConfig] = React.useState<AppGlobalConfig>(DEFAULT_APP_CONFIG);

  React.useEffect(() => {
    fetchAppConfig().then(setAppConfig);
    supabase.auth.getSession().then(({ data: { session } }) => {
      const user = session?.user;
      if (user) {
        supabase
          .from('profiles')
          .select('plan, plan_expires_at')
          .eq('id', user.id)
          .maybeSingle()
          .then(({ data, error }) => {
            if (data && !error) setUserPlan(isProActive(data) ? 'pro' : 'free');
          });
      }
    });
  }, []);

  const benefits = [
    { text: 'Propostas ilimitadas', isSoon: false },
    { text: 'Aviso no celular quando o cliente abre a proposta', isSoon: false },
    { text: 'Opções de pacote para o cliente escolher', isSoon: false },
    { text: 'Sugestão de follow-up inteligente', isSoon: false },
    { text: 'Suporte prioritário', isSoon: false },
    { text: 'Templates profissionais', isSoon: true },
  ];

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }} bounces={false}>
        <PremiumHeader radius={34} maxWidth={560} style={{ paddingBottom: 34 }}>
          <TouchableOpacity style={styles.closeBtn} onPress={() => router.back()} activeOpacity={0.75}>
            <AppIcon name="x" size={20} color="#fff" />
          </TouchableOpacity>

          <View style={styles.proCardContent}>
            <View style={styles.tagWrap}>
              <Text style={styles.tagText}>PROPOZ PRO</Text>
            </View>
            <Text style={styles.cardTitle}>Eleve o nível do seu negócio</Text>
            <Text style={styles.cardSub}>
              Ferramentas criadas para ajudar você a fechar muito mais propostas e aumentar a confiança dos seus clientes.
            </Text>
          </View>
        </PremiumHeader>

        <ResponsiveContainer maxWidth={560}>
          <View style={styles.benefitsWrapper}>
            <Text style={styles.benefitsIntroText}>O que você leva no plano Pro:</Text>
            <View style={styles.benefitsCard}>
              {benefits.map((item, index) => (
                <View
                  key={index}
                  style={[
                    styles.benefitRow,
                    item.isSoon && { opacity: 0.65 },
                    index === benefits.length - 1 && { marginBottom: 0 },
                  ]}
                >
                  <View
                    style={[
                      styles.iconBox,
                      { backgroundColor: item.isSoon ? C.grayBg : C.blueBg },
                    ]}
                  >
                    <AppIcon
                      name={item.isSoon ? 'clock' : 'check'}
                      size={14}
                      color={item.isSoon ? C.muted : C.blue}
                    />
                  </View>
                  <Text style={[styles.benefitText, item.isSoon && { color: C.muted }]}>
                    {item.text}
                  </Text>
                  {item.isSoon && (
                    <View style={styles.soonBadge}>
                      <Text style={styles.soonText}>EM BREVE</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>
          </View>

          <View style={styles.pricingBox}>
            <Text style={styles.pricingEyebrow}>ASSINATURA MENSAL</Text>
            <Text style={[styles.pricingVal, TABULAR_NUMS]}>
              R$ {formatBRLPrice(appConfig.pro_price_brl)}
              <Text style={styles.pricingPeriod}> /mês</Text>
            </Text>
            <Text style={styles.pricingSub}>Menos de R$ 1 por dia. Sem taxas surpresas.</Text>
            <Text style={styles.noAdsText}>Sem anúncios. Nem no plano grátis.</Text>
          </View>
        </ResponsiveContainer>
      </ScrollView>

      {/* FOOTER CTA */}
      <View style={styles.footer}>
        <ResponsiveContainer maxWidth={560}>
          {userPlan === 'pro' ? (
            <>
              <View style={[styles.btnPrimary, { backgroundColor: C.greenBg, borderWidth: 1, borderColor: C.greenBorder }]}>
                <Text style={[styles.btnPrimaryTxt, { color: C.greenText }]}>Esse é o seu plano atual</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  const supPhone = normalizeWhatsappPhone(appConfig.support_whatsapp || '5551992731667');
                  Linking.openURL(
                    `https://wa.me/${supPhone}?text=Ol%C3%A1%2C%20gostaria%20de%20cancelar%20minha%20assinatura%20Pro`
                  );
                }}
              >
                <Text
                  style={[
                    styles.cancelTxt,
                    { color: C.redText, textDecorationLine: 'underline', marginTop: 6 },
                  ]}
                >
                  Solicitar cancelamento da assinatura
                </Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={[styles.btnPrimary, SHADOWS.primaryBtn]}
                activeOpacity={0.85}
                onPress={async () => {
                  const {
                    data: { session },
                  } = await supabase.auth.getSession();
                  const user = session?.user;
                  const baseUrl = appConfig.checkout_url || DEFAULT_APP_CONFIG.checkout_url;
                  const sep = baseUrl.includes('?') ? '&' : '?';
                  const checkoutLink = baseUrl + (user?.email ? `${sep}email=${encodeURIComponent(user.email)}` : '');

                  Linking.openURL(checkoutLink);
                }}
              >
                <Text style={styles.btnPrimaryTxt}>Assinar Plano Pro</Text>
              </TouchableOpacity>
              <Text style={styles.cancelTxt}>Cancele quando quiser</Text>
            </>
          )}
        </ResponsiveContainer>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  closeBtn: {
    alignSelf: 'flex-end',
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    borderRadius: 19,
  },
  proCardContent: { paddingRight: 8 },
  tagWrap: {
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignSelf: 'flex-start',
    marginBottom: 14,
  },
  tagText: {
    color: C.blueLt,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  cardTitle: {
    color: C.white,
    fontSize: 30,
    fontWeight: '800',
    lineHeight: 36,
    letterSpacing: -0.5,
    marginBottom: 10,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  cardSub: {
    color: C.blueA65,
    fontSize: 14,
    lineHeight: 22,
  },
  benefitsWrapper: {
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 14,
  },
  benefitsIntroText: {
    fontSize: 12,
    color: C.muted,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 10,
  },
  benefitsCard: {
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    padding: 18,
    ...SHADOWS.card,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  benefitText: {
    flex: 1,
    fontSize: 15,
    color: C.ink,
    fontWeight: '600',
    lineHeight: 21,
  },
  soonBadge: {
    backgroundColor: C.grayBg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginLeft: 10,
  },
  soonText: {
    fontSize: 9,
    fontWeight: '800',
    color: C.muted,
  },
  pricingBox: {
    marginHorizontal: 20,
    padding: 22,
    backgroundColor: C.white,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: C.blueBorder,
    alignItems: 'center',
    ...SHADOWS.card,
  },
  pricingEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: C.blue,
    letterSpacing: 1,
    marginBottom: 6,
  },
  pricingVal: {
    fontSize: 36,
    fontWeight: '800',
    color: C.navy,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  pricingPeriod: {
    fontSize: 17,
    fontWeight: '600',
    color: C.muted,
  },
  pricingSub: {
    fontSize: 12,
    color: C.muted,
    marginTop: 6,
    fontWeight: '500',
  },
  noAdsText: {
    fontSize: 12,
    color: C.blueText,
    marginTop: 4,
    fontWeight: '700',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.borderSubtle,
    ...SHADOWS.floating,
  },
  btnPrimary: {
    backgroundColor: C.blue,
    borderRadius: 16,
    paddingVertical: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  btnPrimaryTxt: {
    color: C.white,
    fontSize: 16,
    fontWeight: '700',
  },
  cancelTxt: {
    color: C.subtle,
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
});
