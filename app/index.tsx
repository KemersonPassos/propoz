import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { ClipPath, Defs, Line, Path, Polygon, Rect } from 'react-native-svg';
import PremiumHeader from '../components/ui/PremiumHeader';
import ResponsiveContainer from '../components/ui/ResponsiveContainer';
import { C, SHADOWS } from '../constants/colors';
import { FONT_DISPLAY, FONT_SANS } from '../constants/typography';
import { showAlert } from '../lib/helpers';
import { supabase } from '../lib/supabase';

const GoogleMark = () => (
  <Svg width={18} height={18} viewBox="0 0 24 24">
    <Path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <Path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <Path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <Path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </Svg>
);

const LogoPropozOficialBlue = () => (
  <View style={{ alignItems: 'center' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <Svg width={62} height={62} viewBox="0 0 56 56" fill="none">
        <Defs>
          <ClipPath id="B-bot">
            <Polygon points="20,6 48,6 48,44 20,44 20,29 41,23 20,23" />
          </ClipPath>
          <ClipPath id="B-top">
            <Polygon points="20,6 48,6 48,23 41,23 20,29 20,6" />
          </ClipPath>
          <ClipPath id="B-lin">
            <Polygon points="20,29 48,23 48,44 20,44" />
          </ClipPath>
        </Defs>

        <Rect x="7" y="14" width="26" height="32" rx="5" fill="rgba(255,255,255,0.16)" />
        <Rect x="13" y="10" width="26" height="32" rx="5" fill="rgba(255,255,255,0.24)" />
        <Rect x="20" y="6" width="28" height="38" rx="5" fill="rgba(255,255,255,0.95)" clipPath="url(#B-bot)" />
        <Rect x="20" y="6" width="28" height="38" rx="5" fill="rgba(255,255,255,0.95)" clipPath="url(#B-top)" />

        <Line
          x1="26"
          y1="31"
          x2="43"
          y2="31"
          stroke="rgba(26,86,219,0.3)"
          strokeWidth="2"
          strokeLinecap="round"
          clipPath="url(#B-lin)"
        />
        <Line
          x1="26"
          y1="36"
          x2="38"
          y2="36"
          stroke="rgba(26,86,219,0.3)"
          strokeWidth="2"
          strokeLinecap="round"
          clipPath="url(#B-lin)"
        />

        <Polygon points="37,3 25,27 34,27 22,53 45,22 36,22" fill={C.blue} />
      </Svg>

      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <Text
          style={{
            fontSize: 42,
            fontWeight: '800',
            color: '#ffffff',
            letterSpacing: -2,
            ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
          }}
        >
          propo
        </Text>
        <Text
          style={{
            fontSize: 42,
            fontWeight: '800',
            color: C.blueLt,
            letterSpacing: -2,
            ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
          }}
        >
          z
        </Text>
      </View>
    </View>

    <Text
      style={{
        fontSize: 13,
        color: 'rgba(255,255,255,0.68)',
        fontWeight: '500',
        marginTop: 10,
        letterSpacing: 0.4,
        ...(FONT_SANS ? { fontFamily: FONT_SANS } : {}),
      }}
    >
      propostas que fecham negócios
    </Text>
  </View>
);

export default function App() {
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  const params = useLocalSearchParams<{
    email?: string;
    name?: string;
    phone?: string;
    signup?: string;
  }>();

  const [email, setEmail] = useState(params.email ? String(params.email) : '');
  const [password, setPassword] = useState('');
  const [focusedField, setFocusedField] = useState<'email' | 'password' | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    if (params.email) {
      setEmail(String(params.email));
    }
  }, [params.email]);

  useEffect(() => {
    let active = true;
    supabase.auth
      .getSession()
      .then(async ({ data: { session } }) => {
        if (!active) return;
        if (session?.user) {
          await checkOnboardingAndRedirect(session.user.id);
        } else {
          setCheckingSession(false);
        }
      })
      .catch(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function checkOnboardingAndRedirect(userId: string) {
    try {
      const [{ data: profile }, { count: servicesCount }] = await Promise.all([
        supabase.from('profiles').select('onboarding_completed').eq('id', userId).maybeSingle(),
        supabase.from('services').select('*', { count: 'exact', head: true }).eq('user_id', userId),
      ]);

      if ((profile && profile.onboarding_completed) || (servicesCount && servicesCount > 0)) {
        router.replace('/home');
      } else {
        router.replace('/onboarding/areas');
      }
    } catch {
      router.replace('/onboarding/areas');
    }
  }

  async function handleGoogleSignIn() {
    setLoading(true);
    try {
      const redirectTo =
        Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : undefined;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: redirectTo ? { redirectTo } : undefined,
      });
      if (error) {
        showAlert('Login com Google indisponível', 'Use seu e-mail e senha para entrar ou criar sua conta.');
      }
    } catch {
      showAlert('Login com Google indisponível', 'Use seu e-mail e senha para entrar ou criar sua conta.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSignIn() {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      showAlert('Atenção', 'Preencha e-mail e senha.');
      return;
    }
    setLoading(true);

    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error) {
      setLoading(false);
      showAlert('Erro', error.message);
    } else if (data.user) {
      await checkOnboardingAndRedirect(data.user.id);
      setLoading(false);
    }
  }

  async function handleSignUp() {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      showAlert('Atenção', 'Preencha e-mail e senha para criar sua conta.');
      return;
    }
    if (password.length < 6) {
      showAlert('Atenção', 'A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    setLoading(true);

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
    });

    if (error) {
      setLoading(false);
      showAlert('Erro', error.message);
      return;
    }

    if (data.user) {
      const profilePayload: Record<string, any> = {
        id: data.user.id,
        onboarding_completed: false,
      };
      if (params.name) profilePayload.owner_name = String(params.name).trim();
      if (params.phone) profilePayload.phone = String(params.phone).trim();

      await supabase.from('profiles').upsert(profilePayload);

      if (!data.session) {
        showAlert(
          'Confirme seu e-mail',
          'Enviamos um link de confirmação para o seu e-mail. Depois de confirmar, faça login!'
        );
        setLoading(false);
        return;
      }

      showAlert('Sucesso', 'Conta criada com sucesso!');
      router.replace('/onboarding/areas');
      setLoading(false);
    } else {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      showAlert('Informe seu e-mail', 'Digite seu e-mail no campo acima para enviarmos o link de redefinição.');
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail);
      if (error) throw error;
      showAlert('Link enviado!', `Verifique a caixa de entrada de ${cleanEmail} para redefinir sua senha.`);
    } catch (e: any) {
      showAlert('Erro', e.message || 'Não foi possível enviar o link.');
    } finally {
      setLoading(false);
    }
  }

  if (checkingSession) {
    return (
      <View style={{ flex: 1, backgroundColor: C.navy, justifyContent: 'center', alignItems: 'center' }}>
        <StatusBar barStyle="light-content" />
        <LogoPropozOficialBlue />
        <ActivityIndicator color="#fff" style={{ marginTop: 28 }} />
      </View>
    );
  }

  const fromLandingSignup = params.signup === '1';

  return (
    <View style={{ flex: 1, backgroundColor: C.canvas }}>
      <PremiumHeader
        radius={32}
        maxWidth={460}
        style={{
          height: isWide ? 220 : 235,
          justifyContent: 'center',
          alignItems: 'center',
          paddingTop: Platform.OS === 'ios' ? 48 : 30,
          paddingBottom: 24,
        }}
        innerStyle={{ alignItems: 'center' }}
      >
        <LogoPropozOficialBlue />
      </PremiumHeader>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: isWide ? 28 : 24,
          paddingBottom: 40,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <ResponsiveContainer maxWidth={460}>
          <View style={isWide ? styles.webCard : undefined}>
            {fromLandingSignup && (
              <View style={styles.landingBanner}>
                <Text style={styles.landingBannerTitle}>
                  Quase lá{params.name ? `, ${String(params.name).split(' ')[0]}` : ''}!
                </Text>
                <Text style={styles.landingBannerSub}>
                  Defina uma senha abaixo e toque em “Criar conta grátis” para começar.
                </Text>
              </View>
            )}

            <Text style={styles.sectionLabel}>ENTRAR COM</Text>

            <TouchableOpacity
              style={styles.btnGoogle}
              activeOpacity={0.75}
              onPress={handleGoogleSignIn}
              disabled={loading}
            >
              <GoogleMark />
              <Text style={styles.btnGoogleText}>Continuar com Google</Text>
            </TouchableOpacity>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>ou use seu e-mail</Text>
              <View style={styles.dividerLine} />
            </View>

            <TextInput
              style={[styles.inputField, focusedField === 'email' && styles.inputFocused]}
              placeholder="Seu e-mail"
              value={email}
              onChangeText={setEmail}
              onFocus={() => setFocusedField('email')}
              onBlur={() => setFocusedField(null)}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholderTextColor={C.subtle}
            />

            <TextInput
              style={[styles.inputField, focusedField === 'password' && styles.inputFocused]}
              placeholder="Senha"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
              onFocus={() => setFocusedField('password')}
              onBlur={() => setFocusedField(null)}
              placeholderTextColor={C.subtle}
            />

            <TouchableOpacity
              onPress={handleForgotPassword}
              style={{ alignSelf: 'flex-end', marginBottom: 16 }}
              disabled={loading}
            >
              <Text style={styles.forgotText}>Esqueci minha senha</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={fromLandingSignup ? handleSignUp : handleSignIn}
              disabled={loading}
              activeOpacity={0.85}
            >
              <View style={[styles.btnPrimary, loading && { opacity: 0.7 }]}>
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.btnPrimaryText}>
                    {fromLandingSignup ? 'Criar conta grátis' : 'Entrar'}
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={fromLandingSignup ? handleSignIn : handleSignUp}
              disabled={loading}
              activeOpacity={0.8}
              style={{ marginTop: 12 }}
            >
              <View style={styles.btnCreateAccount}>
                <Text style={styles.btnCreateAccountText}>
                  {fromLandingSignup ? 'Já tenho conta · Entrar' : 'Criar conta grátis'}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </ResponsiveContainer>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  webCard: {
    backgroundColor: C.white,
    borderRadius: 24,
    padding: 28,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    ...SHADOWS.card,
  },
  landingBanner: {
    backgroundColor: C.blueBg,
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 14,
    padding: 14,
    marginBottom: 20,
  },
  landingBannerTitle: { fontSize: 15, fontWeight: '800', color: C.blueText, marginBottom: 3 },
  landingBannerSub: { fontSize: 12, color: C.blueLink, lineHeight: 18 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  btnGoogle: {
    width: '100%',
    backgroundColor: C.white,
    borderColor: C.borderDark,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    ...SHADOWS.cardSubtle,
  },
  btnGoogleText: { fontSize: 14, fontWeight: '600', color: C.ink },
  dividerRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 16 },
  dividerLine: { flex: 1, height: 1, backgroundColor: C.borderDark },
  dividerText: { fontSize: 12, color: C.subtle, paddingHorizontal: 12, fontWeight: '500' },
  inputField: {
    width: '100%',
    fontSize: 15,
    borderColor: C.borderDark,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: C.white,
    color: C.ink,
    marginBottom: 12,
  },
  inputFocused: {
    borderColor: C.blue,
    backgroundColor: C.white,
  },
  forgotText: { fontSize: 12, fontWeight: '700', color: C.blue },
  btnPrimary: {
    width: '100%',
    backgroundColor: C.blue,
    borderRadius: 14,
    padding: 16,
    alignItems: 'center',
    ...SHADOWS.primaryBtn,
  },
  btnPrimaryText: { color: C.white, fontSize: 16, fontWeight: '700' },
  btnCreateAccount: {
    width: '100%',
    padding: 15,
    borderColor: C.blueBorder,
    borderWidth: 1.5,
    borderRadius: 14,
    backgroundColor: C.blueBg,
    alignItems: 'center',
  },
  btnCreateAccountText: {
    color: C.blue,
    fontSize: 15,
    fontWeight: '700',
  },
});
