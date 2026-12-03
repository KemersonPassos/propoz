import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { C } from '../constants/colors';
import {
  AppCategoryConfig,
  AppGlobalConfig,
  CatalogTemplateItem,
  clearAppConfigCache,
  DEFAULT_APP_CONFIG,
  fetchAppConfig,
  fetchCatalogTemplates,
  formatBRLPrice,
} from '../lib/appConfig';
import { copyText, openWhatsApp, showAlert } from '../lib/helpers';
import { supabase } from '../lib/supabase';

type AdminTab = 'overview' | 'users' | 'catalog' | 'config' | 'logs';
type UserFilter = 'all' | 'pro' | 'near_limit' | 'no_onboarding' | 'suspended';

const IconArrowLeft = () => (
  <Svg width={14} height={14} viewBox="0 0 16 16" fill="none">
    <Polyline points="10,4 6,8 10,12" stroke="#fff" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export default function AdminDashboard() {
  const { width } = useWindowDimensions();
  const isWide = width >= 860;

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [currentUserEmail, setCurrentUserEmail] = useState<string>('');

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loadingTab, setLoadingTab] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // 1. Overview
  const [overview, setOverview] = useState<any>(null);

  // 2. Users
  const [users, setUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [editingUser, setEditingUser] = useState<any>(null);
  const [userPlanDraft, setUserPlanDraft] = useState<'free' | 'pro'>('free');
  const [userDaysDraft, setUserDaysDraft] = useState<string>('30');
  const [userSuspendedDraft, setUserSuspendedDraft] = useState(false);
  const [userLimitDraft, setUserLimitDraft] = useState('');
  const [userNotesDraft, setUserNotesDraft] = useState('');
  const [userResetOnbDraft, setUserResetOnbDraft] = useState(false);
  const [savingUser, setSavingUser] = useState(false);

  // 3. Config & Catalog
  const [configDraft, setConfigDraft] = useState<AppGlobalConfig>(DEFAULT_APP_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);
  const [newCatTitle, setNewCatTitle] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('⚡');

  const [templates, setTemplates] = useState<CatalogTemplateItem[]>([]);
  const [tplCatFilter, setTplCatFilter] = useState<string>('Todas');
  const [editingTemplate, setEditingTemplate] = useState<Partial<CatalogTemplateItem> | null>(null);
  const [savingTemplate, setSavingTemplate] = useState(false);

  // 4. Logs & Webhooks
  const [logSubTab, setLogSubTab] = useState<'errors' | 'webhooks'>('errors');
  const [showResolvedLogs, setShowResolvedLogs] = useState(false);
  const [errorLogs, setErrorLogs] = useState<any[]>([]);
  const [webhookLogs, setWebhookLogs] = useState<any[]>([]);
  const [reconcilingWebhook, setReconcilingWebhook] = useState<any>(null);
  const [reconcileSearch, setReconcileSearch] = useState('');

  const checkAccess = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/');
        return;
      }
      setCurrentUserId(user.id);
      setCurrentUserEmail(user.email || '');

      const { data: prof } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', user.id)
        .maybeSingle();

      setIsAdmin(Boolean(prof?.is_admin));
    } catch {
      setIsAdmin(false);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    checkAccess();
  }, [checkAccess]);

  const loadOverview = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_get_overview');
    if (error) throw error;
    setOverview(data);
  }, []);

  const loadUsers = useCallback(
    async (searchOverride?: string, filterOverride?: UserFilter) => {
      const { data, error } = await supabase.rpc('admin_list_users', {
        p_search: searchOverride ?? userSearch,
        p_filter: filterOverride ?? userFilter,
      });
      if (error) throw error;
      setUsers(Array.isArray(data) ? data : []);
    },
    [userSearch, userFilter]
  );

  const loadConfigAndCatalog = useCallback(async () => {
    const [cfg, tpls] = await Promise.all([fetchAppConfig(true), fetchCatalogTemplates(true)]);
    setConfigDraft(cfg);
    setTemplates(tpls);
  }, []);

  const loadLogs = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_get_logs');
    if (error) throw error;
    setErrorLogs(Array.isArray(data?.errors) ? data.errors : []);
    setWebhookLogs(Array.isArray(data?.webhooks) ? data.webhooks : []);
  }, []);

  const refreshActiveTab = useCallback(
    async (isPull = false) => {
      if (!isAdmin) return;
      if (!isPull) setLoadingTab(true);
      try {
        if (activeTab === 'overview') await loadOverview();
        else if (activeTab === 'users') await loadUsers();
        else if (activeTab === 'catalog' || activeTab === 'config') await loadConfigAndCatalog();
        else if (activeTab === 'logs') await loadLogs();
      } catch (e: any) {
        showAlert('Erro Admin', e?.message || 'Verifique se a migration SQL admin_setup foi executada no Supabase.');
      } finally {
        setLoadingTab(false);
        setRefreshing(false);
      }
    },
    [isAdmin, activeTab, loadOverview, loadUsers, loadConfigAndCatalog, loadLogs]
  );

  useEffect(() => {
    if (isAdmin) {
      refreshActiveTab();
    }
  }, [isAdmin, activeTab]);

  // Actions: Users
  const openUserModal = (u: any) => {
    setEditingUser(u);
    const isCurrentlyPro =
      u.plan === 'pro' && (!u.plan_expires_at || new Date(u.plan_expires_at).getTime() > Date.now());
    setUserPlanDraft(isCurrentlyPro ? 'pro' : 'free');
    setUserDaysDraft('30');
    setUserSuspendedDraft(Boolean(u.is_suspended));
    setUserLimitDraft(u.custom_monthly_limit ? String(u.custom_monthly_limit) : '');
    setUserNotesDraft(u.plan_notes || '');
    setUserResetOnbDraft(false);
  };

  const handleSaveUser = async () => {
    if (!editingUser) return;
    setSavingUser(true);
    try {
      const parsedDays = parseInt(userDaysDraft, 10);
      const parsedLimit = userLimitDraft.trim() ? parseInt(userLimitDraft.trim(), 10) : null;
      const { error } = await supabase.rpc('admin_update_user', {
        p_user_id: editingUser.id,
        p_plan: userPlanDraft,
        p_days: userPlanDraft === 'pro' ? (Number.isFinite(parsedDays) ? parsedDays : 30) : 0,
        p_is_suspended: userSuspendedDraft,
        p_custom_limit: parsedLimit && parsedLimit > 0 ? parsedLimit : null,
        p_reset_onboarding: userResetOnbDraft,
        p_notes: userNotesDraft.trim(),
      });
      if (error) throw error;
      setEditingUser(null);
      showAlert('Salvo', 'Usuário atualizado com sucesso.');
      await Promise.all([loadUsers(), loadOverview().catch(() => {})]);
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Não foi possível atualizar usuário.');
    } finally {
      setSavingUser(false);
    }
  };

  // Actions: App Config
  const saveGlobalConfig = async (nextConfig: AppGlobalConfig) => {
    setSavingConfig(true);
    try {
      const { error } = await supabase.rpc('admin_save_app_config', {
        p_config: nextConfig,
      });
      if (error) throw error;
      await clearAppConfigCache();
      setConfigDraft(nextConfig);
      showAlert('Configurações salvas!', 'As mudanças já valem para o app inteiro.');
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Falha ao salvar configurações.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddCategory = () => {
    const title = newCatTitle.trim();
    if (!title) return showAlert('Atenção', 'Informe o nome da categoria.');
    const exists = configDraft.categories.some(
      (c) => c.title.toLowerCase() === title.toLowerCase()
    );
    if (exists) return showAlert('Atenção', 'Essa categoria já existe.');

    const nextCat: AppCategoryConfig = {
      id: title,
      title,
      desc: newCatDesc.trim() || 'Serviços especializados',
      icon: newCatIcon.trim() || '⚡',
      active: true,
    };
    const nextConfig: AppGlobalConfig = {
      ...configDraft,
      categories: [...configDraft.categories, nextCat],
    };
    setNewCatTitle('');
    setNewCatDesc('');
    saveGlobalConfig(nextConfig);
  };

  const toggleCategoryActive = (catId: string) => {
    const nextCats = configDraft.categories.map((c) =>
      c.id === catId ? { ...c, active: !c.active } : c
    );
    saveGlobalConfig({ ...configDraft, categories: nextCats });
  };

  // Actions: Templates
  const handleSaveTemplate = async () => {
    if (!editingTemplate?.name?.trim() || !editingTemplate?.category?.trim()) {
      return showAlert('Atenção', 'Preencha categoria e nome do serviço.');
    }
    setSavingTemplate(true);
    try {
      const { error } = await supabase.rpc('admin_upsert_template', {
        p_id: editingTemplate.id && !String(editingTemplate.id).startsWith('tpl-') ? editingTemplate.id : null,
        p_category: editingTemplate.category.trim(),
        p_name: editingTemplate.name.trim(),
        p_description: (editingTemplate.description || '').trim(),
        p_price: Number(editingTemplate.suggested_price) || 0,
        p_is_active: editingTemplate.is_active !== false,
        p_sort_order: Number(editingTemplate.sort_order) || templates.length + 1,
      });
      if (error) throw error;
      setEditingTemplate(null);
      await loadConfigAndCatalog();
      showAlert('Sucesso', 'Template salvo no catálogo inicial.');
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Não foi possível salvar template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (tplId: string) => {
    try {
      const { error } = await supabase.rpc('admin_delete_template', { p_id: tplId });
      if (error) throw error;
      await loadConfigAndCatalog();
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Não foi possível excluir template.');
    }
  };

  // Actions: Logs & Webhooks
  const handleResolveLog = async (logId: string, resolved: boolean) => {
    try {
      const { error } = await supabase.rpc('admin_resolve_log', {
        p_log_id: logId,
        p_resolved: resolved,
      });
      if (error) throw error;
      setErrorLogs((prev) => prev.map((l) => (l.id === logId ? { ...l, resolved } : l)));
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Falha ao atualizar log.');
    }
  };

  const openReconcileModal = async (webhook: any) => {
    setReconcilingWebhook(webhook);
    setReconcileSearch(webhook.customer_email || '');
    if (users.length === 0) {
      try {
        await loadUsers('', 'all');
      } catch {}
    }
  };

  const handleConfirmReconcile = async (targetUserId: string) => {
    if (!reconcilingWebhook) return;
    try {
      const { error } = await supabase.rpc('admin_reconcile_webhook', {
        p_webhook_id: reconcilingWebhook.id,
        p_target_user_id: targetUserId,
        p_days: 30,
      });
      if (error) throw error;
      setReconcilingWebhook(null);
      showAlert('Sucesso', 'Plano Pro ativado por 30 dias e webhook reconciliado!');
      await Promise.all([loadLogs(), loadOverview().catch(() => {})]);
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Não foi possível vincular pagamento.');
    }
  };

  const filteredLogs = useMemo(() => {
    return showResolvedLogs ? errorLogs : errorLogs.filter((l) => !l.resolved);
  }, [errorLogs, showResolvedLogs]);

  const filteredTemplates = useMemo(() => {
    if (tplCatFilter === 'Todas') return templates;
    return templates.filter((t) => t.category.toLowerCase() === tplCatFilter.toLowerCase());
  }, [templates, tplCatFilter]);

  const reconcileCandidates = useMemo(() => {
    const q = reconcileSearch.trim().toLowerCase();
    if (!q) return users.slice(0, 8);
    return users
      .filter(
        (u) =>
          String(u.email || '').toLowerCase().includes(q) ||
          String(u.owner_name || '').toLowerCase().includes(q) ||
          String(u.company_name || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [users, reconcileSearch]);

  if (checkingAuth) {
    return (
      <View style={[s.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={C.blue} />
      </View>
    );
  }

  if (!isAdmin) {
    const promoSql = `ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false;\nINSERT INTO public.profiles (id, is_admin) VALUES ('${currentUserId}', true) ON CONFLICT (id) DO UPDATE SET is_admin = true;`;
    return (
      <View style={[s.container, { justifyContent: 'center', alignItems: 'center', padding: 24 }]}>
        <StatusBar barStyle="light-content" />
        <View style={s.lockCard}>
          <Text style={s.lockBadge}>ACESSO RESTRITO</Text>
          <Text style={s.lockTitle}>Painel do Administrador</Text>
          <Text style={s.lockSub}>
            Esta área é exclusiva para contas com permissão administrativa ({currentUserEmail || 'usuário atual'}).
          </Text>
          <View style={s.sqlBox}>
            <Text style={s.sqlLabel}>SQL para ativar seu usuário no Supabase:</Text>
            <Text style={s.sqlCode} selectable>
              {promoSql}
            </Text>
          </View>
          <TouchableOpacity
            style={s.btnPrimary}
            onPress={async () => {
              const ok = await copyText(promoSql);
              showAlert(ok ? 'SQL Copiado!' : 'Copie o SQL', promoSql);
            }}
          >
            <Text style={s.btnPrimaryTxt}>Copiar SQL de Ativação</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.btnOutline} onPress={checkAccess}>
            <Text style={s.btnOutlineTxt}>Já executei · Verificar acesso</Text>
          </TouchableOpacity>
          <TouchableOpacity style={{ paddingVertical: 12, alignItems: 'center' }} onPress={() => router.replace('/home' as any)}>
            <Text style={{ color: C.muted, fontWeight: '700' }}>← Voltar ao App</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const k = overview?.kpis || {};
  const f = overview?.funnel || {};
  const hotLeads: any[] = Array.isArray(overview?.hot_leads) ? overview.hot_leads : [];
  const topCategories: any[] = Array.isArray(overview?.top_categories) ? overview.top_categories : [];
  const maxFunnel = Math.max(1, Number(f.signed_up) || 1);

  return (
    <View style={s.container}>
      <StatusBar barStyle="light-content" />

      {/* HEADER ESCURO ADMINISTRATIVO */}
      <View style={s.header}>
        <View style={[s.headerInner, isWide && { maxWidth: 1180, alignSelf: 'center', width: '100%' }]}>
          <View style={s.headerTop}>
            <TouchableOpacity onPress={() => router.replace('/profile' as any)} style={s.backBtn} activeOpacity={0.7}>
              <IconArrowLeft />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.headerEyebrow}>PROPOZ BACKOFFICE</Text>
              <Text style={s.headerTitle}>Painel do Administrador</Text>
            </View>
            <TouchableOpacity style={s.refreshBtn} onPress={() => refreshActiveTab()}>
              <Text style={s.refreshBtnTxt}>↻ Atualizar</Text>
            </TouchableOpacity>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabBar}>
            {(
              [
                { id: 'overview', label: '📊 Visão Geral' },
                { id: 'users', label: '👥 Usuários' },
                { id: 'catalog', label: '🧩 Categorias & Catálogo' },
                { id: 'config', label: '⚙️ Configurações' },
                {
                  id: 'logs',
                  label: `🛡 Erros & Webhooks${
                    (k.open_errors || 0) + (k.unmatched_webhooks || 0) > 0
                      ? ` (${(k.open_errors || 0) + (k.unmatched_webhooks || 0)})`
                      : ''
                  }`,
                },
              ] as { id: AdminTab; label: string }[]
            ).map((t) => {
              const active = activeTab === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setActiveTab(t.id)}
                  style={[s.tabPill, active && s.tabPillActive]}
                  activeOpacity={0.8}
                >
                  <Text style={[s.tabPillTxt, active && s.tabPillTxtActive]}>{t.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* BODY */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[
          s.bodyContent,
          isWide && { maxWidth: 1180, alignSelf: 'center', width: '100%' },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              refreshActiveTab(true);
            }}
            tintColor={C.blue}
          />
        }
      >
        {loadingTab && !refreshing ? (
          <ActivityIndicator color={C.blue} size="large" style={{ marginVertical: 48 }} />
        ) : null}

        {/* ═════════════════════════════════════════ */}
        {/* ABA 1: VISÃO GERAL (KPIs, FUNIL, LEADS)   */}
        {/* ═════════════════════════════════════════ */}
        {activeTab === 'overview' && !loadingTab && (
          <View style={{ gap: 16 }}>
            <View style={[s.kpiGrid, isWide && s.kpiGridWide]}>
              <View style={[s.kpiCard, isWide && s.kpiCardWide, { borderLeftWidth: 4, borderLeftColor: C.blue }]}>
                <Text style={s.kpiLbl}>MRR ESTIMADO</Text>
                <Text style={[s.kpiVal, { color: C.blue }]}>R$ {formatBRLPrice(k.estimated_mrr || 0)}</Text>
                <Text style={s.kpiSub}>
                  {k.pro_active || 0} Pro ativo(s) × R$ {formatBRLPrice(k.pro_price_brl || 19.9)}
                </Text>
              </View>

              <View style={[s.kpiCard, isWide && s.kpiCardWide, { borderLeftWidth: 4, borderLeftColor: C.green }]}>
                <Text style={s.kpiLbl}>ASSINANTES & USUÁRIOS</Text>
                <Text style={s.kpiVal}>
                  {k.total_users || 0} <Text style={{ fontSize: 13, color: C.muted }}>({k.free_users || 0} Free)</Text>
                </Text>
                <Text style={s.kpiSub}>
                  {k.pro_expiring_5d || 0} vencem em 5d · {k.pro_expired || 0} expirado(s)
                </Text>
              </View>

              <View style={[s.kpiCard, isWide && s.kpiCardWide, { borderLeftWidth: 4, borderLeftColor: '#15803D' }]}>
                <Text style={s.kpiLbl}>GMV APROVADO (CLIENTES)</Text>
                <Text style={[s.kpiVal, { color: '#15803D' }]}>
                  R$ {formatBRLPrice(k.gmv_approved_month || 0)}
                </Text>
                <Text style={s.kpiSub}>
                  Acumulado total: R$ {formatBRLPrice(k.gmv_approved_total || 0)}
                </Text>
              </View>

              <View style={[s.kpiCard, isWide && s.kpiCardWide, { borderLeftWidth: 4, borderLeftColor: C.orange }]}>
                <Text style={s.kpiLbl}>USO & CONVERSÃO GLOBAL</Text>
                <Text style={s.kpiVal}>
                  {k.proposals_month || 0} <Text style={{ fontSize: 13, color: C.muted }}>no mês</Text>
                </Text>
                <Text style={s.kpiSub}>
                  {k.open_rate_pct || 0}% abertas · {k.approval_rate_pct || 0}% aprovadas
                </Text>
              </View>
            </View>

            {/* ALERTAS DE SAÚDE */}
            {((k.open_errors || 0) > 0 || (k.unmatched_webhooks || 0) > 0) && (
              <TouchableOpacity
                style={s.healthAlert}
                onPress={() => setActiveTab('logs')}
                activeOpacity={0.85}
              >
                <Text style={s.healthAlertTxt}>
                  ⚠️ Atenção: {k.open_errors || 0} erro(s) pendente(s) e {k.unmatched_webhooks || 0} pagamento(s) aguardando vínculo. Toque para revisar →
                </Text>
              </TouchableOpacity>
            )}

            <View style={[isWide ? { flexDirection: 'row', gap: 16 } : { gap: 16 }]}>
              {/* FUNIL DE ATIVAÇÃO */}
              <View style={[s.sectionCard, isWide && { flex: 1 }]}>
                <Text style={s.sectionTitle}>Funil de Ativação SaaS</Text>
                {(
                  [
                    { label: 'Contas criadas', val: f.signed_up || 0, color: '#64748B' },
                    { label: 'Onboarding concluído', val: f.completed_onboarding || 0, color: '#3B82F6' },
                    { label: 'Empresa configurada', val: f.configured_company || 0, color: '#2563EB' },
                    { label: 'Criou 1ª proposta', val: f.created_first_proposal || 0, color: '#1A56DB' },
                    { label: 'Quase no limite (Free)', val: f.near_paywall_month || 0, color: '#EA580C' },
                    { label: 'Assinantes Pro ativos', val: f.converted_pro || 0, color: '#16A34A' },
                  ] as const
                ).map((step) => {
                  const pct = Math.round((step.val / maxFunnel) * 100);
                  return (
                    <View key={step.label} style={{ marginBottom: 12 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink }}>{step.label}</Text>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: C.ink }}>
                          {step.val} ({pct}%)
                        </Text>
                      </View>
                      <View style={s.barTrack}>
                        <View style={[s.barFill, { width: `${Math.max(4, pct)}%`, backgroundColor: step.color }]} />
                      </View>
                    </View>
                  );
                })}
              </View>

              {/* TOP NICHOS */}
              <View style={[s.sectionCard, isWide && { flex: 1 }]}>
                <Text style={s.sectionTitle}>Nichos Mais Ativos</Text>
                {topCategories.length === 0 ? (
                  <Text style={s.emptyTxt}>Sem propostas registradas ainda.</Text>
                ) : (
                  topCategories.map((cat, idx) => (
                    <View key={idx} style={s.rankRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.rankName}>{cat.category}</Text>
                        <Text style={s.rankMeta}>{cat.proposals_count} propostas geradas</Text>
                      </View>
                      <Text style={s.rankVal}>R$ {formatBRLPrice(cat.approved_value || 0)}</Text>
                    </View>
                  ))
                )}
              </View>
            </View>

            {/* HOT LEADS (FREE PERTO DO LIMITE) */}
            <View style={s.sectionCard}>
              <Text style={s.sectionTitle}>🔥 Leads Quentes (Free perto/no limite mensal)</Text>
              {hotLeads.length === 0 ? (
                <Text style={s.emptyTxt}>Nenhum usuário Free atingiu a zona de paywall este mês.</Text>
              ) : (
                hotLeads.map((lead) => (
                  <View key={lead.id} style={s.leadRow}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <Text style={s.leadName}>
                        {lead.company_name || lead.owner_name || lead.email || 'Técnico'}
                      </Text>
                      <Text style={s.leadMeta}>
                        {lead.email || 'Sem e-mail'} · {lead.month_proposals}/{lead.limit} propostas no mês
                      </Text>
                    </View>
                    {lead.phone ? (
                      <TouchableOpacity
                        style={s.wppMiniBtn}
                        onPress={() =>
                          openWhatsApp(
                            `Olá ${lead.owner_name?.split(' ')[0] || ''}! Vi que você já usou ${lead.month_proposals}/${lead.limit} propostas no Propoz este mês. Quer ajuda para liberar propostas ilimitadas?`,
                            lead.phone
                          )
                        }
                      >
                        <Text style={s.wppMiniBtnTxt}>WhatsApp</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={s.manageMiniBtn}
                        onPress={() => {
                          setActiveTab('users');
                          setUserFilter('near_limit');
                        }}
                      >
                        <Text style={s.manageMiniBtnTxt}>Ver usuário</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))
              )}
            </View>
          </View>
        )}

        {/* ═════════════════════════════════════════ */}
        {/* ABA 2: CRM DE USUÁRIOS                    */}
        {/* ═════════════════════════════════════════ */}
        {activeTab === 'users' && !loadingTab && (
          <View style={{ gap: 14 }}>
            <View style={s.sectionCard}>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                <TextInput
                  style={[s.input, { flex: 1, marginBottom: 0 }]}
                  placeholder="Buscar por nome, empresa, e-mail ou cidade..."
                  value={userSearch}
                  onChangeText={setUserSearch}
                  onSubmitEditing={() => loadUsers(userSearch, userFilter)}
                  placeholderTextColor={C.subtle}
                />
                <TouchableOpacity
                  style={[s.btnPrimary, { paddingHorizontal: 16, marginTop: 0 }]}
                  onPress={() => loadUsers(userSearch, userFilter)}
                >
                  <Text style={s.btnPrimaryTxt}>Buscar</Text>
                </TouchableOpacity>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(
                  [
                    { k: 'all', l: 'Todos' },
                    { k: 'pro', l: 'Pro Ativos' },
                    { k: 'near_limit', l: 'No Limite' },
                    { k: 'no_onboarding', l: 'Sem Onboarding' },
                    { k: 'suspended', l: 'Suspensos' },
                  ] as { k: UserFilter; l: string }[]
                ).map((flt) => {
                  const active = userFilter === flt.k;
                  return (
                    <TouchableOpacity
                      key={flt.k}
                      style={[s.chip, active && s.chipActive]}
                      onPress={() => {
                        setUserFilter(flt.k);
                        loadUsers(userSearch, flt.k);
                      }}
                    >
                      <Text style={[s.chipTxt, active && s.chipTxtActive]}>{flt.l}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {users.length === 0 ? (
              <View style={s.sectionCard}>
                <Text style={s.emptyTxt}>Nenhum usuário encontrado.</Text>
              </View>
            ) : (
              users.map((u) => {
                const isPro =
                  u.plan === 'pro' &&
                  (!u.plan_expires_at || new Date(u.plan_expires_at).getTime() > Date.now());
                return (
                  <View key={u.id} style={s.userCard}>
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={s.userName}>
                          {u.company_name || u.owner_name || u.email || 'Sem nome'}
                        </Text>
                        <View style={[s.badge, isPro ? s.badgePro : s.badgeFree]}>
                          <Text style={[s.badgeTxt, isPro ? { color: C.greenText } : { color: C.muted }]}>
                            {isPro ? 'PRO' : 'FREE'}
                          </Text>
                        </View>
                        {u.is_admin && (
                          <View style={[s.badge, { backgroundColor: '#EFF6FF' }]}>
                            <Text style={[s.badgeTxt, { color: C.blue }]}>ADMIN</Text>
                          </View>
                        )}
                        {u.is_suspended && (
                          <View style={[s.badge, { backgroundColor: C.redBg }]}>
                            <Text style={[s.badgeTxt, { color: C.redText }]}>SUSPENSO</Text>
                          </View>
                        )}
                      </View>

                      <Text style={s.userMeta}>
                        {u.email || 'E-mail indisponível'}
                        {u.city ? ` · ${u.city}` : ''}
                      </Text>
                      <Text style={s.userStats}>
                        Mês: {u.month_proposals || 0} · Total: {u.total_proposals || 0} · Fechado: R${' '}
                        {formatBRLPrice(u.approved_value || 0)}
                        {u.plan_expires_at
                          ? ` · Expira em ${new Date(u.plan_expires_at).toLocaleDateString('pt-BR')}`
                          : ''}
                      </Text>
                    </View>

                    <TouchableOpacity style={s.manageBtn} onPress={() => openUserModal(u)}>
                      <Text style={s.manageBtnTxt}>Gerenciar</Text>
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </View>
        )}

        {/* ═════════════════════════════════════════ */}
        {/* ABA 3: CATEGORIAS & TEMPLATES             */}
        {/* ═════════════════════════════════════════ */}
        {activeTab === 'catalog' && !loadingTab && (
          <View style={{ gap: 16 }}>
            <View style={s.sectionCard}>
              <Text style={s.sectionTitle}>Áreas de Serviço do App</Text>
              <Text style={s.sectionSub}>
                Áreas ativas aparecem no Onboarding e nas opções do Perfil de todos os usuários.
              </Text>

              <View style={{ gap: 8, marginBottom: 16 }}>
                {configDraft.categories.map((cat) => (
                  <View key={cat.id} style={s.catRow}>
                    <Text style={{ fontSize: 20 }}>{cat.icon}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={s.catTitle}>{cat.title}</Text>
                      <Text style={s.catDesc}>{cat.desc}</Text>
                    </View>
                    <Switch
                      value={cat.active}
                      onValueChange={() => toggleCategoryActive(cat.id)}
                      trackColor={{ false: '#CBD5E1', true: '#BFDBFE' }}
                      thumbColor={cat.active ? C.blue : '#f4f3f4'}
                    />
                  </View>
                ))}
              </View>

              <Text style={s.fieldLabel}>ADICIONAR NOVA ÁREA</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                <TextInput
                  style={[s.input, { width: 58, textAlign: 'center', marginBottom: 0 }]}
                  value={newCatIcon}
                  onChangeText={setNewCatIcon}
                  placeholder="⚡"
                />
                <TextInput
                  style={[s.input, { flex: 1, marginBottom: 0 }]}
                  value={newCatTitle}
                  onChangeText={setNewCatTitle}
                  placeholder="Nome (ex: Energia Solar)"
                />
              </View>
              <TextInput
                style={s.input}
                value={newCatDesc}
                onChangeText={setNewCatDesc}
                placeholder="Descrição curta (ex: Painéis, inversores, manutenção)"
              />
              <TouchableOpacity style={s.btnPrimary} onPress={handleAddCategory} disabled={savingConfig}>
                <Text style={s.btnPrimaryTxt}>+ Adicionar Área</Text>
              </TouchableOpacity>
            </View>

            <View style={s.sectionCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={[s.sectionTitle, { marginBottom: 0 }]}>Templates do Onboarding</Text>
                <TouchableOpacity
                  style={s.manageBtn}
                  onPress={() =>
                    setEditingTemplate({
                      category: configDraft.categories[0]?.title || 'CFTV',
                      name: '',
                      description: '',
                      suggested_price: 100,
                      is_active: true,
                    })
                  }
                >
                  <Text style={s.manageBtnTxt}>+ Novo Serviço</Text>
                </TouchableOpacity>
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 12 }}>
                {['Todas', ...configDraft.categories.map((c) => c.title)].map((cat) => (
                  <TouchableOpacity
                    key={cat}
                    style={[s.chip, tplCatFilter === cat && s.chipActive]}
                    onPress={() => setTplCatFilter(cat)}
                  >
                    <Text style={[s.chipTxt, tplCatFilter === cat && s.chipTxtActive]}>{cat}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {filteredTemplates.map((tpl) => (
                <View key={tpl.id} style={s.tplRow}>
                  <View style={{ flex: 1, paddingRight: 10 }}>
                    <Text style={s.catTitle}>
                      {tpl.name} {!tpl.is_active ? '(Inativo)' : ''}
                    </Text>
                    <Text style={s.catDesc}>
                      {tpl.category} · R$ {formatBRLPrice(tpl.suggested_price)} · {tpl.description}
                    </Text>
                  </View>
                  <TouchableOpacity style={s.manageMiniBtn} onPress={() => setEditingTemplate({ ...tpl })}>
                    <Text style={s.manageMiniBtnTxt}>Editar</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* ═════════════════════════════════════════ */}
        {/* ABA 4: CONFIGURAÇÕES GLOBAIS              */}
        {/* ═════════════════════════════════════════ */}
        {activeTab === 'config' && !loadingTab && (
          <View style={s.sectionCard}>
            <Text style={s.sectionTitle}>Parâmetros Globais do App</Text>
            <Text style={s.sectionSub}>
              Alterações aqui refletem imediatamente em todos os usuários sem precisar publicar nova versão.
            </Text>

            <Text style={s.fieldLabel}>Limite mensal gratuito (Plano Free)</Text>
            <TextInput
              style={s.input}
              keyboardType="numeric"
              value={String(configDraft.free_monthly_limit)}
              onChangeText={(v) =>
                setConfigDraft((prev) => ({
                  ...prev,
                  free_monthly_limit: parseInt(v, 10) || 0,
                }))
              }
            />

            <Text style={s.fieldLabel}>Preço do Plano Pro (R$)</Text>
            <TextInput
              style={s.input}
              keyboardType="numeric"
              value={String(configDraft.pro_price_brl)}
              onChangeText={(v) =>
                setConfigDraft((prev) => ({
                  ...prev,
                  pro_price_brl: parseFloat(v.replace(',', '.')) || 0,
                }))
              }
            />

            <Text style={s.fieldLabel}>URL Oficial do Checkout (AbacatePay / Asaas)</Text>
            <TextInput
              style={s.input}
              autoCapitalize="none"
              value={configDraft.checkout_url}
              onChangeText={(v) => setConfigDraft((prev) => ({ ...prev, checkout_url: v }))}
            />

            <Text style={s.fieldLabel}>WhatsApp Oficial de Suporte (com DDI 55)</Text>
            <TextInput
              style={s.input}
              keyboardType="phone-pad"
              value={configDraft.support_whatsapp}
              onChangeText={(v) => setConfigDraft((prev) => ({ ...prev, support_whatsapp: v }))}
            />

            <View style={s.bannerConfigBox}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={s.catTitle}>Banner Global na Home</Text>
                  <Text style={s.catDesc}>Exibe um aviso no topo da Home de todos os técnicos.</Text>
                </View>
                <Switch
                  value={configDraft.global_banner_enabled}
                  onValueChange={(val) =>
                    setConfigDraft((prev) => ({ ...prev, global_banner_enabled: val }))
                  }
                  trackColor={{ false: '#CBD5E1', true: '#BFDBFE' }}
                  thumbColor={configDraft.global_banner_enabled ? C.blue : '#f4f3f4'}
                />
              </View>
              <Text style={s.fieldLabel}>Texto do Banner</Text>
              <TextInput
                style={s.input}
                value={configDraft.global_banner_text}
                onChangeText={(v) => setConfigDraft((prev) => ({ ...prev, global_banner_text: v }))}
                placeholder="Ex: Novidade! Agora você pode adicionar itens avulsos e descontos."
              />
              <Text style={s.fieldLabel}>Link ao clicar (opcional)</Text>
              <TextInput
                style={[s.input, { marginBottom: 0 }]}
                autoCapitalize="none"
                value={configDraft.global_banner_url}
                onChangeText={(v) => setConfigDraft((prev) => ({ ...prev, global_banner_url: v }))}
                placeholder="https://..."
              />
            </View>

            <TouchableOpacity
              style={[s.btnPrimary, { marginTop: 16 }]}
              onPress={() => saveGlobalConfig(configDraft)}
              disabled={savingConfig}
            >
              {savingConfig ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={s.btnPrimaryTxt}>Salvar Configurações Globais</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {/* ═════════════════════════════════════════ */}
        {/* ABA 5: ERROS & WEBHOOKS                   */}
        {/* ═════════════════════════════════════════ */}
        {activeTab === 'logs' && !loadingTab && (
          <View style={{ gap: 14 }}>
            <View style={s.subTabBar}>
              <TouchableOpacity
                style={[s.subTabBtn, logSubTab === 'errors' && s.subTabBtnActive]}
                onPress={() => setLogSubTab('errors')}
              >
                <Text style={[s.subTabTxt, logSubTab === 'errors' && s.subTabTxtActive]}>
                  Erros do App ({errorLogs.filter((l) => !l.resolved).length} abertos)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.subTabBtn, logSubTab === 'webhooks' && s.subTabBtnActive]}
                onPress={() => setLogSubTab('webhooks')}
              >
                <Text style={[s.subTabTxt, logSubTab === 'webhooks' && s.subTabTxtActive]}>
                  Webhooks ({webhookLogs.filter((w) => w.status === 'unmatched_user').length} pendentes)
                </Text>
              </TouchableOpacity>
            </View>

            {logSubTab === 'errors' ? (
              <View style={s.sectionCard}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <Text style={[s.sectionTitle, { marginBottom: 0 }]}>Monitor de Erros</Text>
                  <TouchableOpacity onPress={() => setShowResolvedLogs((v) => !v)}>
                    <Text style={{ color: C.blue, fontWeight: '700', fontSize: 12 }}>
                      {showResolvedLogs ? 'Ocultar resolvidos' : 'Mostrar resolvidos'}
                    </Text>
                  </TouchableOpacity>
                </View>

                {filteredLogs.length === 0 ? (
                  <Text style={s.emptyTxt}>Nenhum erro registrado neste filtro.</Text>
                ) : (
                  filteredLogs.map((log) => (
                    <View key={log.id} style={s.logCard}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                        <Text style={s.logScope}>
                          [{log.platform || 'app'}] {log.scope}
                        </Text>
                        <Text style={s.logDate}>
                          {new Date(log.created_at).toLocaleString('pt-BR')}
                        </Text>
                      </View>
                      <Text style={s.logMessage}>{log.message}</Text>
                      {log.email || log.owner_name ? (
                        <Text style={s.logUser}>Usuário: {log.owner_name || log.email}</Text>
                      ) : null}
                      <TouchableOpacity
                        style={[s.resolveBtn, log.resolved && { backgroundColor: C.greenBg }]}
                        onPress={() => handleResolveLog(log.id, !log.resolved)}
                      >
                        <Text style={[s.resolveBtnTxt, log.resolved && { color: C.greenText }]}>
                          {log.resolved ? '✓ Resolvido (reabrir)' : 'Marcar como resolvido'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>
            ) : (
              <View style={s.sectionCard}>
                <Text style={s.sectionTitle}>Auditoria de Webhooks de Pagamento</Text>
                {webhookLogs.length === 0 ? (
                  <Text style={s.emptyTxt}>Nenhum evento de webhook recebido ainda.</Text>
                ) : (
                  webhookLogs.map((wh) => (
                    <View key={wh.id} style={s.logCard}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <Text style={s.logScope}>
                          {String(wh.provider || '').toUpperCase()} · {wh.event_type}
                        </Text>
                        <View
                          style={[
                            s.badge,
                            wh.status === 'processed' || wh.status === 'reconciled'
                              ? s.badgePro
                              : wh.status === 'unmatched_user'
                                ? { backgroundColor: C.orangeBg }
                                : { backgroundColor: C.redBg },
                          ]}
                        >
                          <Text
                            style={[
                              s.badgeTxt,
                              wh.status === 'processed' || wh.status === 'reconciled'
                                ? { color: C.greenText }
                                : wh.status === 'unmatched_user'
                                  ? { color: C.orangeTitle }
                                  : { color: C.redText },
                            ]}
                          >
                            {wh.status}
                          </Text>
                        </View>
                      </View>
                      <Text style={s.logUser}>
                        E-mail: {wh.customer_email || 'Não enviado'} · Customer ID: {wh.customer_id || '—'}
                      </Text>
                      <Text style={s.logDate}>{new Date(wh.created_at).toLocaleString('pt-BR')}</Text>
                      {wh.error_message ? (
                        <Text style={{ color: C.redText, fontSize: 12, marginTop: 4 }}>{wh.error_message}</Text>
                      ) : null}
                      {wh.status === 'unmatched_user' && (
                        <TouchableOpacity
                          style={[s.btnPrimary, { marginTop: 10, paddingVertical: 10 }]}
                          onPress={() => openReconcileModal(wh)}
                        >
                          <Text style={[s.btnPrimaryTxt, { fontSize: 13 }]}>
                            Vincular Usuário & Ativar Pro
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ))
                )}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* MODAL GERENCIAR USUÁRIO */}
      <Modal
        visible={!!editingUser}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingUser(null)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <Text style={s.modalTitle}>
              {editingUser?.company_name || editingUser?.owner_name || editingUser?.email}
            </Text>
            <Text style={s.modalSub}>{editingUser?.email || editingUser?.id}</Text>

            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              <Text style={s.fieldLabel}>PLANO DO USUÁRIO</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <TouchableOpacity
                  style={[s.modeBtn, userPlanDraft === 'free' && s.modeBtnActive]}
                  onPress={() => setUserPlanDraft('free')}
                >
                  <Text style={[s.modeBtnTxt, userPlanDraft === 'free' && { color: C.blue }]}>Free</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.modeBtn, userPlanDraft === 'pro' && s.modeBtnActive]}
                  onPress={() => setUserPlanDraft('pro')}
                >
                  <Text style={[s.modeBtnTxt, userPlanDraft === 'pro' && { color: C.blue }]}>Pro</Text>
                </TouchableOpacity>
              </View>

              {userPlanDraft === 'pro' && (
                <>
                  <Text style={s.fieldLabel}>DURAÇÃO (DIAS · 0 = CORTESIA VITALÍCIA)</Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                    {['30', '90', '365', '0'].map((d) => (
                      <TouchableOpacity
                        key={d}
                        style={[s.chip, userDaysDraft === d && s.chipActive]}
                        onPress={() => setUserDaysDraft(d)}
                      >
                        <Text style={[s.chipTxt, userDaysDraft === d && s.chipTxtActive]}>
                          {d === '0' ? 'Vitalício' : `+${d}d`}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput
                    style={s.input}
                    keyboardType="numeric"
                    value={userDaysDraft}
                    onChangeText={setUserDaysDraft}
                  />
                </>
              )}

              <Text style={s.fieldLabel}>LIMITE MENSAL CUSTOMIZADO (VAZIO = GLOBAL)</Text>
              <TextInput
                style={s.input}
                keyboardType="numeric"
                value={userLimitDraft}
                onChangeText={setUserLimitDraft}
                placeholder={`Padrão global (${configDraft.free_monthly_limit})`}
              />

              <Text style={s.fieldLabel}>OBSERVAÇÕES INTERNAS (ADMIN)</Text>
              <TextInput
                style={s.input}
                value={userNotesDraft}
                onChangeText={setUserNotesDraft}
                placeholder="Ex: Parceiro teste, pagou via PIX manual..."
              />

              <View style={s.switchRow}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>Resetar Onboarding</Text>
                <Switch value={userResetOnbDraft} onValueChange={setUserResetOnbDraft} />
              </View>

              <View style={s.switchRow}>
                <Text style={{ fontSize: 13, fontWeight: '700', color: C.redText }}>Suspender Conta</Text>
                <Switch value={userSuspendedDraft} onValueChange={setUserSuspendedDraft} />
              </View>

              {editingUser?.phone ? (
                <TouchableOpacity
                  style={[s.wppMiniBtn, { alignSelf: 'stretch', alignItems: 'center', paddingVertical: 12, marginTop: 8 }]}
                  onPress={() => openWhatsApp('Olá! Aqui é do suporte do Propoz.', editingUser.phone)}
                >
                  <Text style={s.wppMiniBtnTxt}>Chamar no WhatsApp ({editingUser.phone})</Text>
                </TouchableOpacity>
              ) : null}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity style={[s.btnOutline, { flex: 1, marginTop: 0 }]} onPress={() => setEditingUser(null)}>
                <Text style={s.btnOutlineTxt}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btnPrimary, { flex: 1, marginTop: 0 }]} onPress={handleSaveUser} disabled={savingUser}>
                {savingUser ? <ActivityIndicator color="#fff" /> : <Text style={s.btnPrimaryTxt}>Salvar</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* MODAL EDITAR / CRIAR TEMPLATE DE CATÁLOGO */}
      <Modal
        visible={!!editingTemplate}
        animationType="slide"
        transparent
        onRequestClose={() => setEditingTemplate(null)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <Text style={s.modalTitle}>{editingTemplate?.id ? 'Editar Template' : 'Novo Template'}</Text>

            <Text style={s.fieldLabel}>ÁREA / CATEGORIA</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
              {configDraft.categories.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[s.chip, editingTemplate?.category === c.title && s.chipActive]}
                  onPress={() => setEditingTemplate((prev) => ({ ...prev, category: c.title }))}
                >
                  <Text style={[s.chipTxt, editingTemplate?.category === c.title && s.chipTxtActive]}>
                    {c.title}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={s.fieldLabel}>NOME DO SERVIÇO</Text>
            <TextInput
              style={s.input}
              value={editingTemplate?.name || ''}
              onChangeText={(v) => setEditingTemplate((prev) => ({ ...prev, name: v }))}
              placeholder="Ex: Instalação Inversor Solar"
            />

            <Text style={s.fieldLabel}>DESCRIÇÃO CURTA</Text>
            <TextInput
              style={s.input}
              value={editingTemplate?.description || ''}
              onChangeText={(v) => setEditingTemplate((prev) => ({ ...prev, description: v }))}
            />

            <Text style={s.fieldLabel}>PREÇO SUGERIDO (R$)</Text>
            <TextInput
              style={s.input}
              keyboardType="numeric"
              value={String(editingTemplate?.suggested_price ?? '')}
              onChangeText={(v) =>
                setEditingTemplate((prev) => ({
                  ...prev,
                  suggested_price: parseFloat(v.replace(',', '.')) || 0,
                }))
              }
            />

            <View style={s.switchRow}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: C.ink }}>Ativo no Onboarding</Text>
              <Switch
                value={editingTemplate?.is_active !== false}
                onValueChange={(val) => setEditingTemplate((prev) => ({ ...prev, is_active: val }))}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <TouchableOpacity style={[s.btnOutline, { flex: 1, marginTop: 0 }]} onPress={() => setEditingTemplate(null)}>
                <Text style={s.btnOutlineTxt}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[s.btnPrimary, { flex: 1, marginTop: 0 }]} onPress={handleSaveTemplate} disabled={savingTemplate}>
                {savingTemplate ? <ActivityIndicator color="#fff" /> : <Text style={s.btnPrimaryTxt}>Salvar</Text>}
              </TouchableOpacity>
            </View>

            {editingTemplate?.id && !String(editingTemplate.id).startsWith('tpl-') && (
              <TouchableOpacity
                style={{ paddingVertical: 12, alignItems: 'center', marginTop: 6 }}
                onPress={() => {
                  const idToDel = String(editingTemplate.id);
                  setEditingTemplate(null);
                  handleDeleteTemplate(idToDel);
                }}
              >
                <Text style={{ color: C.redText, fontWeight: '700' }}>Excluir Template</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>

      {/* MODAL RECONCILIAR WEBHOOK */}
      <Modal
        visible={!!reconcilingWebhook}
        animationType="slide"
        transparent
        onRequestClose={() => setReconcilingWebhook(null)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalSheet}>
            <Text style={s.modalTitle}>Vincular Pagamento ao Usuário</Text>
            <Text style={s.modalSub}>
              Pagador: {reconcilingWebhook?.customer_email || reconcilingWebhook?.customer_id || 'Desconhecido'}
            </Text>
            <TextInput
              style={s.input}
              placeholder="Buscar usuário por e-mail ou nome..."
              value={reconcileSearch}
              onChangeText={setReconcileSearch}
            />
            <ScrollView style={{ maxHeight: 280 }}>
              {reconcileCandidates.map((u) => (
                <TouchableOpacity
                  key={u.id}
                  style={s.rankRow}
                  onPress={() => handleConfirmReconcile(u.id)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={s.rankName}>{u.owner_name || u.company_name || 'Sem nome'}</Text>
                    <Text style={s.rankMeta}>{u.email || u.id}</Text>
                  </View>
                  <Text style={{ color: C.blue, fontWeight: '800', fontSize: 12 }}>Ativar Pro →</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity style={s.btnOutline} onPress={() => setReconcilingWebhook(null)}>
              <Text style={s.btnOutlineTxt}>Fechar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bgLight },
  header: {
    backgroundColor: '#0D1626',
    paddingTop: Platform.OS === 'ios' ? 54 : 36,
    paddingBottom: 14,
    paddingHorizontal: 16,
  },
  headerInner: {},
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerEyebrow: { fontSize: 10, fontWeight: '800', color: '#93C5FD', letterSpacing: 1.2 },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#FFFFFF' },
  refreshBtn: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  refreshBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  tabBar: { gap: 8 },
  tabPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  tabPillActive: { backgroundColor: C.blue },
  tabPillTxt: { fontSize: 12, fontWeight: '700', color: '#94A3B8' },
  tabPillTxtActive: { color: '#FFFFFF' },
  bodyContent: { padding: 16, paddingBottom: 48 },

  kpiGrid: { gap: 12 },
  kpiGridWide: { flexDirection: 'row', flexWrap: 'wrap' },
  kpiCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: C.borderDark,
  },
  kpiCardWide: { width: '48.8%' },
  kpiLbl: { fontSize: 10, fontWeight: '800', color: C.muted, letterSpacing: 0.7, marginBottom: 6 },
  kpiVal: { fontSize: 24, fontWeight: '800', color: C.ink },
  kpiSub: { fontSize: 12, color: C.muted, marginTop: 4 },

  healthAlert: {
    backgroundColor: C.orangeBg,
    borderWidth: 1,
    borderColor: C.orangeBdr,
    borderRadius: 12,
    padding: 14,
  },
  healthAlertTxt: { color: C.orangeTitle, fontSize: 13, fontWeight: '700' },

  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: C.borderDark,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: C.ink, marginBottom: 12 },
  sectionSub: { fontSize: 12, color: C.muted, marginBottom: 14, lineHeight: 18 },
  emptyTxt: { fontSize: 13, color: C.muted, textAlign: 'center', paddingVertical: 14 },

  barTrack: { height: 8, borderRadius: 4, backgroundColor: '#F1F5F9', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },

  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  rankName: { fontSize: 13, fontWeight: '700', color: C.ink },
  rankMeta: { fontSize: 11, color: C.muted, marginTop: 2 },
  rankVal: { fontSize: 13, fontWeight: '800', color: C.greenText },

  leadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  leadName: { fontSize: 14, fontWeight: '700', color: C.ink },
  leadMeta: { fontSize: 12, color: C.muted, marginTop: 2 },
  wppMiniBtn: { backgroundColor: C.greenWa, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  wppMiniBtnTxt: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },
  manageMiniBtn: { backgroundColor: C.blueBg, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  manageMiniBtnTxt: { color: C.blue, fontWeight: '700', fontSize: 12 },

  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderDark,
  },
  chipActive: { backgroundColor: C.blue, borderColor: C.blue },
  chipTxt: { fontSize: 12, fontWeight: '700', color: C.muted },
  chipTxtActive: { color: '#FFFFFF' },

  userCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: C.borderDark,
    flexDirection: 'row',
    alignItems: 'center',
  },
  userName: { fontSize: 15, fontWeight: '700', color: C.ink },
  userMeta: { fontSize: 12, color: C.muted, marginTop: 3 },
  userStats: { fontSize: 11, color: C.blueText, fontWeight: '600', marginTop: 4 },
  badge: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  badgePro: { backgroundColor: C.greenBg },
  badgeFree: { backgroundColor: C.grayBg },
  badgeTxt: { fontSize: 10, fontWeight: '800' },
  manageBtn: { backgroundColor: C.blue, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  manageBtnTxt: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },

  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  catTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  catDesc: { fontSize: 12, color: C.muted, marginTop: 2 },
  tplRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },

  fieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    textTransform: 'uppercase',
    marginBottom: 6,
    marginTop: 6,
  },
  input: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: C.ink,
    marginBottom: 10,
  },
  bannerConfigBox: {
    backgroundColor: C.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.borderDark,
    padding: 14,
    marginTop: 8,
  },
  btnPrimary: {
    backgroundColor: C.blue,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPrimaryTxt: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  btnOutline: {
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 10,
  },
  btnOutlineTxt: { color: C.ink, fontWeight: '700', fontSize: 14 },

  subTabBar: { flexDirection: 'row', gap: 8 },
  subTabBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  subTabBtnActive: { backgroundColor: '#0D1626', borderColor: '#0D1626' },
  subTabTxt: { fontSize: 12, fontWeight: '700', color: C.muted },
  subTabTxtActive: { color: '#FFFFFF' },

  logCard: {
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  logScope: { fontSize: 12, fontWeight: '800', color: C.ink },
  logDate: { fontSize: 11, color: C.subtle },
  logMessage: { fontSize: 13, color: C.ink, marginTop: 4, lineHeight: 18 },
  logUser: { fontSize: 11, color: C.muted, marginTop: 4 },
  resolveBtn: {
    marginTop: 8,
    alignSelf: 'flex-start',
    backgroundColor: C.blueBg,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  resolveBtnTxt: { fontSize: 11, fontWeight: '700', color: C.blue },

  lockCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    width: '100%',
    maxWidth: 480,
    borderWidth: 1,
    borderColor: C.borderDark,
  },
  lockBadge: { fontSize: 11, fontWeight: '800', color: C.redText, letterSpacing: 1, marginBottom: 6 },
  lockTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 6 },
  lockSub: { fontSize: 13, color: C.muted, lineHeight: 19, marginBottom: 16 },
  sqlBox: { backgroundColor: '#0D1626', borderRadius: 12, padding: 14, marginBottom: 16 },
  sqlLabel: { fontSize: 10, fontWeight: '700', color: '#93C5FD', marginBottom: 6 },
  sqlCode: { fontSize: 12, color: '#F8FAFC', fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 22,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  modalSub: { fontSize: 12, color: C.muted, marginBottom: 14, marginTop: 2 },
  modeBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.borderDark,
    alignItems: 'center',
  },
  modeBtnActive: { backgroundColor: C.blueBg, borderColor: C.blue },
  modeBtnTxt: { fontWeight: '700', color: C.muted },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
});
