import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import BottomNav from '../components/BottomNav';
import { AppIcon } from '../components/ui/Icons';
import PremiumHeader from '../components/ui/PremiumHeader';
import ResponsiveContainer from '../components/ui/ResponsiveContainer';
import { C, SHADOWS } from '../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../constants/typography';
import {
  AppGlobalConfig,
  DEFAULT_APP_CONFIG,
  fetchAppConfig,
  getEffectiveFreeLimit,
  normalizeCategoryKey,
  seedServicesForCategories,
} from '../lib/appConfig';
import { isProActive, showAlert, uploadCompanyLogo } from '../lib/helpers';
import { reportAppError } from '../lib/logger';
import { supabase } from '../lib/supabase';
import { unregisterPushToken } from '../lib/pushNotifications';

const DEFAULT_CATEGORIES = ['CFTV', 'REDES', 'AUTOMAÇÃO', 'ELÉTRICA', 'OUTRO'];

function startOfMonthIso(): string {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

export default function ProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState('');
  const [profile, setProfile] = useState<any>(null);
  const [appConfig, setAppConfig] = useState<AppGlobalConfig>(DEFAULT_APP_CONFIG);

  const [companyName, setCompanyName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [savedCategories, setSavedCategories] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState('');
  // Categorias desmarcadas que ainda têm serviços no catálogo: pergunta antes de salvar.
  const [pendingRemoval, setPendingRemoval] = useState<{ cats: string[]; ids: string[] } | null>(null);

  const [archivedCount, setArchivedCount] = useState(0);
  const [monthlyCount, setMonthlyCount] = useState(0);

  const fetchProfile = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/');
        return;
      }

      setUserId(user.id);
      setUserEmail(user.email || '');

      const [profRes, archRes, monthRes, cfg] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        supabase
          .from('proposals')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('is_archived', true)
          .neq('status', 'excluida'),
        supabase
          .from('proposals')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .gte('created_at', startOfMonthIso()),
        fetchAppConfig(),
      ]);

      setAppConfig(cfg);
      const data = profRes.data;
      if (data) {
        setProfile(data);
        setCompanyName(data.company_name || '');
        setOwnerName(data.owner_name || '');
        setPhone(data.phone || '');
        setCity(data.city || '');
        setLogoUrl(data.logo_url || null);

        const rawCats = data.service_category;
        const parsedCats: string[] = Array.isArray(rawCats)
          ? rawCats.map((c: string) => c.trim().toUpperCase()).filter(Boolean)
          : typeof rawCats === 'string' && rawCats.length > 0
            ? rawCats.split(',').map((c: string) => c.trim().toUpperCase()).filter(Boolean)
            : [];
        setSelectedCategories(parsedCats);
        setSavedCategories(parsedCats);
      }
      setArchivedCount(archRes.count || 0);
      setMonthlyCount(monthRes.count || 0);
    } catch (error) {
      console.log('Erro ao carregar perfil:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchProfile();
    }, [fetchProfile])
  );

  async function handlePickLogo() {
    if (!userId) return;
    try {
      setUploadingLogo(true);
      const finalUrl = await uploadCompanyLogo(userId);
      if (finalUrl) {
        setLogoUrl(finalUrl);
        setProfile((prev: any) => (prev ? { ...prev, logo_url: finalUrl } : prev));
        showAlert('Logo atualizado!', 'O logo da sua empresa foi salvo com sucesso.');
      }
    } catch (error: any) {
      showAlert('Erro no upload', error?.message || 'Não foi possível enviar o logo.');
    } finally {
      setUploadingLogo(false);
    }
  }

  const toggleCategory = (cat: string) => {
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const addCustomCategory = () => {
    const cat = newCategory.trim().toUpperCase();
    if (!cat) return;
    const key = normalizeCategoryKey(cat);
    setSelectedCategories((prev) =>
      prev.some((c) => normalizeCategoryKey(c) === key) ? prev : [...prev, cat]
    );
    setNewCategory('');
  };

  async function handleSave() {
    setSaving(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error('Usuário não autenticado');

      const keep = new Set(selectedCategories.map(normalizeCategoryKey));
      const removed = savedCategories.filter((c) => !keep.has(normalizeCategoryKey(c)));
      if (removed.length > 0) {
        const removedKeys = new Set(removed.map(normalizeCategoryKey));
        const { data: svcs, error: svcError } = await supabase
          .from('services')
          .select('id, category')
          .eq('user_id', user.id);
        if (svcError) throw svcError;
        const ids = (svcs || [])
          .filter((svc: any) => removedKeys.has(normalizeCategoryKey(svc.category)))
          .map((svc: any) => svc.id as string);
        if (ids.length > 0) {
          setPendingRemoval({ cats: removed, ids });
          return;
        }
      }
      await saveProfile(user.id, []);
    } catch (error: any) {
      reportAppError('profile.handleSave', error, { selectedCategories, savedCategories });
      showAlert('Erro', error.message || 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmPendingRemoval(removeServices: boolean) {
    const pending = pendingRemoval;
    setPendingRemoval(null);
    if (!pending) return;
    setSaving(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error('Usuário não autenticado');
      await saveProfile(user.id, removeServices ? pending.ids : []);
    } catch (error: any) {
      reportAppError('profile.confirmPendingRemoval', error, { removeServices });
      showAlert('Erro', error.message || 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile(userId: string, serviceIdsToDelete: string[]) {
    const categoryValue = selectedCategories.join(', ');
    const { error } = await supabase.from('profiles').upsert({
      id: userId,
      company_name: companyName.trim(),
      owner_name: ownerName.trim(),
      phone: phone.trim(),
      city: city.trim(),
      service_category: categoryValue,
      updated_at: new Date().toISOString(),
    });

    if (error) throw error;
    setSavedCategories(selectedCategories);

    if (serviceIdsToDelete.length > 0) {
      const { error: delError } = await supabase
        .from('services')
        .delete()
        .in('id', serviceIdsToDelete)
        .eq('user_id', userId);
      if (delError) throw delError;
    }

    setProfile((prev: any) => ({
      ...prev,
      company_name: companyName.trim(),
      owner_name: ownerName.trim(),
      phone: phone.trim(),
      city: city.trim(),
      service_category: categoryValue,
    }));

    // Categoria selecionada sem nenhum serviço: copia os serviços-modelo dela para o catálogo.
    let seeded = 0;
    try {
      seeded = await seedServicesForCategories(userId, selectedCategories);
    } catch (seedError) {
      reportAppError('profile.seedServicesForCategories', seedError, { selectedCategories });
    }

    showAlert(
      'Sucesso',
      seeded > 0
        ? `Informações salvas! ${seeded} ${seeded === 1 ? 'serviço foi adicionado' : 'serviços foram adicionados'} ao seu catálogo para as categorias selecionadas.`
        : serviceIdsToDelete.length > 0
          ? `Informações salvas! ${serviceIdsToDelete.length} ${serviceIdsToDelete.length === 1 ? 'serviço foi removido' : 'serviços foram removidos'} do catálogo.`
          : 'Informações da empresa e categorias atualizadas!'
    );
  }

  async function handleResetPassword() {
    if (!userEmail) return;
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(userEmail);
      if (error) throw error;
      showAlert('Link enviado!', `Enviamos o link de redefinição de senha para ${userEmail}.`);
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Não foi possível enviar o link.');
    }
  }

  async function handleSignOut() {
    await unregisterPushToken();
    const { error } = await supabase.auth.signOut();
    if (!error) router.replace('/');
  }

  const proActive = isProActive(profile);
  const effectiveLimit = getEffectiveFreeLimit(profile, appConfig);
  const dynamicCats = appConfig.categories
    .filter((c) => c.active)
    .map((c) => c.title.trim().toUpperCase());
  const categoryOptions = Array.from(
    new Set([...(dynamicCats.length ? dynamicCats : DEFAULT_CATEGORIES), ...selectedCategories])
  );

  return (
    <View style={s.container}>
      <PremiumHeader radius={28} maxWidth={780}>
        <View style={s.headerRow}>
          <TouchableOpacity onPress={() => router.replace('/home' as any)} style={s.backBtnBox} activeOpacity={0.75}>
            <AppIcon name="chevron-left" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={s.headerTitle}>Perfil & Empresa</Text>
            <Text style={s.headerSub}>{userEmail || 'Configurações da sua conta'}</Text>
          </View>
        </View>
      </PremiumHeader>

      <ScrollView style={s.body} contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
        <ResponsiveContainer maxWidth={780}>
          {loading ? (
            <ActivityIndicator color={C.blue} style={{ marginTop: 40 }} />
          ) : (
            <>
              {profile?.is_admin === true && (
                <TouchableOpacity
                  style={s.adminCard}
                  activeOpacity={0.85}
                  onPress={() => router.push('/admin' as any)}
                >
                  <View style={s.adminIconBox}>
                    <AppIcon name="zap" size={18} color={C.blueLt} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.adminBadge}>ADMINISTRAÇÃO</Text>
                    <Text style={s.adminTitle}>Painel do Administrador</Text>
                    <Text style={s.adminSub}>
                      Métricas, usuários, categorias, configurações e logs do sistema →
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              {/* 1. IDENTIDADE DA EMPRESA */}
              <TouchableOpacity
                style={s.avatarUpload}
                activeOpacity={0.82}
                onPress={handlePickLogo}
                disabled={uploadingLogo}
              >
                {uploadingLogo ? (
                  <ActivityIndicator color={C.blue} />
                ) : logoUrl ? (
                  <>
                    <Image source={{ uri: logoUrl }} style={s.logoImage} resizeMode="cover" />
                    <View style={s.editBadge}>
                      <AppIcon name="edit-2" size={13} color="#fff" />
                    </View>
                  </>
                ) : (
                  <>
                    <AppIcon name="camera" size={22} color={C.blue} />
                    <Text style={s.avatarText}>Adicionar logo</Text>
                  </>
                )}
              </TouchableOpacity>

              <Text style={s.sectionTitle}>IDENTIDADE DA EMPRESA</Text>
              <View style={s.card}>
                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>Nome da empresa</Text>
                  <TextInput
                    style={s.input}
                    value={companyName}
                    onChangeText={setCompanyName}
                    placeholder="Ex: Sua Empresa Serviços"
                    placeholderTextColor={C.subtle}
                  />
                </View>

                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>Seu nome (Responsável)</Text>
                  <TextInput
                    style={s.input}
                    value={ownerName}
                    onChangeText={setOwnerName}
                    placeholder="Ex: João Silva"
                    placeholderTextColor={C.subtle}
                  />
                </View>

                <View style={s.fieldGroup}>
                  <Text style={s.fieldLabel}>WhatsApp de contato</Text>
                  <TextInput
                    style={s.input}
                    value={phone}
                    onChangeText={setPhone}
                    placeholder="(51) 99999-9999"
                    keyboardType="phone-pad"
                    placeholderTextColor={C.subtle}
                  />
                </View>

                <View style={[s.fieldGroup, { marginBottom: 0 }]}>
                  <Text style={s.fieldLabel}>Cidade / UF</Text>
                  <TextInput
                    style={s.input}
                    value={city}
                    onChangeText={setCity}
                    placeholder="Ex: Porto Alegre, RS"
                    placeholderTextColor={C.subtle}
                  />
                </View>
              </View>

              {/* 2. CATEGORIAS DO CATÁLOGO */}
              <Text style={s.sectionTitle}>CATEGORIAS DO CATÁLOGO</Text>
              <View style={s.card}>
                <Text style={s.cardHint}>
                  Selecione as áreas que aparecem no seu catálogo de serviços:
                </Text>
                <View style={s.chipsWrap}>
                  {categoryOptions.map((cat) => {
                    const active = selectedCategories.includes(cat);
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => toggleCategory(cat)}
                        style={[s.catChip, active && s.catChipActive]}
                        activeOpacity={0.78}
                      >
                        <Text style={[s.catChipTxt, active && s.catChipTxtActive]}>{cat}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={s.newCatRow}>
                  <TextInput
                    style={[s.input, { flex: 1 }]}
                    value={newCategory}
                    onChangeText={setNewCategory}
                    placeholder="Nova categoria (ex: INTERFONIA)"
                    placeholderTextColor={C.subtle}
                    autoCapitalize="characters"
                    onSubmitEditing={addCustomCategory}
                    returnKeyType="done"
                  />
                  <TouchableOpacity style={s.newCatBtn} onPress={addCustomCategory} activeOpacity={0.8}>
                    <Text style={s.newCatBtnTxt}>Adicionar</Text>
                  </TouchableOpacity>
                </View>
                <Text style={s.newCatHint}>
                  Toque numa categoria para marcar ou desmarcar. Depois toque em “Salvar alterações”.
                </Text>
                <TouchableOpacity
                  onPress={() => router.replace('/services' as any)}
                  style={s.inlineLinkRow}
                >
                  <Text style={s.inlineLinkTxt}>Gerenciar serviços e preços →</Text>
                </TouchableOpacity>
              </View>

              <View style={s.infoBox}>
                <AppIcon name="check-circle" size={16} color={C.greenText} />
                <Text style={s.infoText}>
                  Seus dados e logotipo aparecem automaticamente nas propostas web, PDFs e mensagens enviadas.
                </Text>
              </View>

              <TouchableOpacity
                style={[s.btnPrimary, saving && { opacity: 0.7 }]}
                onPress={handleSave}
                disabled={saving}
                activeOpacity={0.85}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={s.btnPrimaryTxt}>Salvar alterações</Text>
                )}
              </TouchableOpacity>

              {/* 3. PLANO ATUAL */}
              <Text style={[s.sectionTitle, { marginTop: 26 }]}>SEU PLANO</Text>
              <View style={[s.planCard, proActive && s.planCardPro]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.planName}>{proActive ? 'Propoz Pro Ativo' : 'Plano Free'}</Text>
                    <Text style={[s.planMeta, TABULAR_NUMS]}>
                      {proActive
                        ? 'Propostas ilimitadas · Rastreamento em tempo real'
                        : `${monthlyCount} de ${effectiveLimit} propostas usadas neste mês`}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={s.planBtn}
                    onPress={() => router.push('/upgrade' as any)}
                    activeOpacity={0.82}
                  >
                    <Text style={s.planBtnTxt}>{proActive ? 'Gerenciar' : 'Fazer Upgrade'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* 4. ARQUIVADAS E CONTA */}
              <Text style={[s.sectionTitle, { marginTop: 22 }]}>CONTA E SEGURANÇA</Text>
              <View style={s.card}>
                <TouchableOpacity
                  style={s.actionRow}
                  onPress={() => router.push('/archived' as any)}
                  activeOpacity={0.75}
                >
                  <AppIcon name="archive" size={18} color={C.muted} />
                  <Text style={s.actionRowText}>Propostas Arquivadas</Text>
                  <View style={s.badgeCount}>
                    <Text style={[s.badgeCountTxt, TABULAR_NUMS]}>{archivedCount}</Text>
                  </View>
                  <AppIcon name="chevron-right" size={16} color={C.subtle} />
                </TouchableOpacity>

                <View style={s.divider} />

                <TouchableOpacity style={s.actionRow} onPress={handleResetPassword} activeOpacity={0.75}>
                  <AppIcon name="lock" size={18} color={C.muted} />
                  <Text style={s.actionRowText}>Alterar senha de acesso</Text>
                  <Text style={{ color: C.blue, fontWeight: '700', fontSize: 13 }}>Enviar link</Text>
                </TouchableOpacity>
              </View>

              <TouchableOpacity style={s.btnSignOut} onPress={handleSignOut}>
                <Text style={s.btnSignOutTxt}>Sair da conta</Text>
              </TouchableOpacity>

              <Text style={s.versionText}>Propoz v1.1.0</Text>
            </>
          )}
        </ResponsiveContainer>
      </ScrollView>

      <Modal
        visible={!!pendingRemoval}
        animationType="fade"
        transparent
        onRequestClose={() => setPendingRemoval(null)}
      >
        <View style={s.confirmOverlay}>
          <View style={s.confirmCard}>
            <Text style={s.confirmTitle}>Remover serviços também?</Text>
            <Text style={s.confirmSub}>
              Você desmarcou {pendingRemoval?.cats.join(', ')}.{' '}
              {pendingRemoval?.ids.length === 1
                ? 'Existe 1 serviço nessa categoria no seu catálogo.'
                : `Existem ${pendingRemoval?.ids.length} serviços nessas categorias no seu catálogo.`}{' '}
              Propostas já criadas não mudam.
            </Text>
            <TouchableOpacity style={s.confirmDeleteBtn} onPress={() => confirmPendingRemoval(true)}>
              <Text style={s.confirmDeleteTxt}>Remover serviços</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.confirmKeepBtn} onPress={() => confirmPendingRemoval(false)}>
              <Text style={s.confirmKeepTxt}>Manter serviços no catálogo</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.confirmCancelLink} onPress={() => setPendingRemoval(null)}>
              <Text style={s.confirmCancelTxt}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <BottomNav active="profile" />
    </View>
  );
}

const s = StyleSheet.create({
  newCatRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  newCatBtn: {
    backgroundColor: C.blue,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  newCatBtnTxt: { color: '#fff', fontWeight: '700', fontSize: 13 },
  newCatHint: { fontSize: 12, color: C.muted, marginTop: 8, lineHeight: 17 },
  confirmOverlay: { flex: 1, backgroundColor: 'rgba(13,22,38,0.55)', justifyContent: 'center', padding: 24 },
  confirmCard: {
    backgroundColor: C.white,
    borderRadius: 24,
    padding: 24,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    ...SHADOWS.card,
  },
  confirmTitle: { fontSize: 18, fontWeight: '800', color: C.ink, marginBottom: 8 },
  confirmSub: { fontSize: 14, color: C.muted, lineHeight: 20, marginBottom: 20 },
  confirmDeleteBtn: {
    backgroundColor: C.redText,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  confirmDeleteTxt: { color: '#fff', fontWeight: '700' },
  confirmKeepBtn: {
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
  },
  confirmKeepTxt: { color: C.ink, fontWeight: '700' },
  confirmCancelLink: { paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  confirmCancelTxt: { color: C.muted, fontWeight: '700' },
  container: { flex: 1, backgroundColor: C.canvas },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtnBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.4,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  headerSub: { fontSize: 12, color: C.blueA65, marginTop: 2 },
  body: { flex: 1 },
  scrollContent: { padding: 18, paddingBottom: 40 },
  avatarUpload: {
    width: 108,
    height: 108,
    borderRadius: 24,
    backgroundColor: C.blueBg,
    borderStyle: 'dashed',
    borderWidth: 2,
    borderColor: C.blueLt,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
    overflow: 'hidden',
    position: 'relative',
    ...SHADOWS.cardSubtle,
  },
  logoImage: { width: 108, height: 108, borderRadius: 22 },
  editBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: C.blue,
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 11, color: C.blue, fontWeight: '700', marginTop: 6 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  card: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    padding: 16,
    marginBottom: 16,
    ...SHADOWS.card,
  },
  cardHint: { fontSize: 12, color: C.muted, marginBottom: 12, lineHeight: 18 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  catChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.borderDark,
    backgroundColor: C.surface,
  },
  catChipActive: { backgroundColor: C.blue, borderColor: C.blue },
  catChipTxt: { fontSize: 12, fontWeight: '700', color: C.ink },
  catChipTxtActive: { color: C.white },
  inlineLinkRow: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.borderLight },
  inlineLinkTxt: { fontSize: 13, fontWeight: '700', color: C.blue },
  fieldGroup: { marginBottom: 14 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1.5,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: C.ink,
  },
  infoBox: {
    backgroundColor: C.greenBg,
    borderWidth: 1,
    borderColor: C.greenBorder,
    borderRadius: 14,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  infoText: { flex: 1, fontSize: 12, color: C.greenText, lineHeight: 18 },
  btnPrimary: {
    backgroundColor: C.blue,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    ...SHADOWS.primaryBtn,
  },
  btnPrimaryTxt: { color: C.white, fontSize: 16, fontWeight: '700' },
  planCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    padding: 16,
    ...SHADOWS.card,
  },
  planCardPro: { backgroundColor: C.blueBg, borderColor: C.blue, borderWidth: 1.5 },
  planName: { fontSize: 16, fontWeight: '800', color: C.ink },
  planMeta: { fontSize: 12, color: C.muted, marginTop: 3 },
  planBtn: {
    backgroundColor: C.blue,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    ...SHADOWS.cardSubtle,
  },
  planBtnTxt: { color: '#fff', fontSize: 12, fontWeight: '700' },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  actionRowText: { flex: 1, fontSize: 14, color: C.ink, fontWeight: '600' },
  badgeCount: {
    backgroundColor: C.blueBg,
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgeCountTxt: { fontSize: 11, fontWeight: '800', color: C.blue },
  divider: { height: 1, backgroundColor: C.borderLight, marginVertical: 12 },
  btnSignOut: { marginTop: 14, alignSelf: 'center', padding: 10 },
  btnSignOutTxt: { color: C.redText, fontSize: 14, fontWeight: '700' },
  versionText: { textAlign: 'center', color: C.subtle, fontSize: 11, marginTop: 6 },
  adminCard: {
    backgroundColor: C.navy,
    borderRadius: 18,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#1E293B',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    ...SHADOWS.navyCard,
  },
  adminIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: C.blueLt,
    letterSpacing: 1,
    marginBottom: 3,
  },
  adminTitle: { fontSize: 16, fontWeight: '800', color: '#FFFFFF', marginBottom: 2 },
  adminSub: { fontSize: 12, color: '#94A3B8', lineHeight: 17 },
});
