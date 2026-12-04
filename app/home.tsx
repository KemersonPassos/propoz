import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  Dimensions,
  Image,
  Linking,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  useWindowDimensions,
  View,
} from 'react-native';
import ConfettiCannon from 'react-native-confetti-cannon';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import BottomNav from '../components/BottomNav';
import { AppIcon } from '../components/ui/Icons';
import PremiumHeader from '../components/ui/PremiumHeader';
import ResponsiveContainer from '../components/ui/ResponsiveContainer';
import { ProposalListSkeleton } from '../components/ui/Skeleton';
import StatusBadge, { getStatusMeta } from '../components/ui/StatusBadge';
import { C, SHADOWS } from '../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../constants/typography';
import {
  AppGlobalConfig,
  DEFAULT_APP_CONFIG,
  fetchAppConfig,
  getEffectiveFreeLimit,
} from '../lib/appConfig';
import {
  buildProposalShareMessage,
  exportProposalPdf,
  formatRelativeTime,
  isProActive,
  openWhatsApp,
  showAlert,
} from '../lib/helpers';
import { supabase } from '../lib/supabase';
import { unregisterPushToken } from '../lib/pushNotifications';

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia,' : h < 18 ? 'Boa tarde,' : 'Boa noite,';
}
function fmtCurrency(v: number): string {
  return v >= 1000 ? `R$ ${(v / 1000).toFixed(1).replace('.', ',')}k` : `R$ ${v}`;
}
function startOfMonth(): string {
  const d = new Date();
  d.setDate(1);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}
function tagLabel(status: string): string {
  return (
    ({
      enviada: 'Enviada',
      visualizada: 'Visualizada',
      fechada: 'Aprovada',
      recusada: 'Recusada',
      aguardando: 'Aguardando',
    })[status] ?? 'Enviada'
  );
}
function statusIcon(status: string) {
  const meta = getStatusMeta(status);
  if (status === 'fechada') return <AppIcon name="check" size={16} color={meta.iconColor} />;
  if (status === 'visualizada') return <AppIcon name="eye" size={16} color={meta.iconColor} />;
  if (status === 'recusada') return <AppIcon name="x" size={16} color={meta.iconColor} />;
  return <AppIcon name="send" size={15} color={meta.iconColor} />;
}

export default function Home() {
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  const [proposals, setProposals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [userName, setUserName] = useState('');
  const [profile, setProfile] = useState<any>(null);
  const [appConfig, setAppConfig] = useState<AppGlobalConfig>(DEFAULT_APP_CONFIG);
  const [lastViewed, setLastViewed] = useState<any>(null);
  const [detailsModalVisible, setDetailsModalVisible] = useState(false);
  const [detailsType, setDetailsType] = useState<'enviadas' | 'aguardando' | 'fechadas' | 'notificacoes' | null>(null);
  const [totalCreated, setTotalCreated] = useState(0);

  const [optionsModalVisible, setOptionsModalVisible] = useState(false);
  const [selectedProposal, setSelectedProposal] = useState<any>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [seenVisualizedIds, setSeenVisualizedIds] = useState<string[]>([]);

  const swipeableRefs = useRef<Record<string, SwipeableMethods | null>>({});
  const openedRowIdRef = useRef<string | null>(null);
  const [activeSwipeId, setActiveSwipeId] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem('seenVisualizedIds')
      .then((val) => {
        if (val) setSeenVisualizedIds(JSON.parse(val));
      })
      .catch(() => {});
  }, []);

  const closeSwipeables = useCallback(() => {
    const openedId = openedRowIdRef.current;
    if (openedId && swipeableRefs.current[openedId]) {
      swipeableRefs.current[openedId]?.close();
    }
    openedRowIdRef.current = null;
    setActiveSwipeId(null);
  }, []);

  const proActive = isProActive(profile);
  const effectiveFreeLimit = getEffectiveFreeLimit(profile, appConfig);

  const handleNewProposal = () => {
    if (activeSwipeId) {
      closeSwipeables();
      return;
    }
    if (!proActive && totalCreated >= effectiveFreeLimit) {
      if (Platform.OS === 'web') {
        const goUpgrade =
          typeof window !== 'undefined' &&
          window.confirm(
            `Você atingiu o limite de ${effectiveFreeLimit} propostas do plano Free. Deseja fazer upgrade para o plano Pro?`
          );
        if (goUpgrade) router.push('/upgrade' as any);
        return;
      }
      Alert.alert(
        'Limite Atingido',
        `Você atingiu o limite de ${effectiveFreeLimit} propostas do plano Free. Faça o upgrade para propostas ilimitadas.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Ver Plano Pro', onPress: () => router.push('/upgrade' as any) },
        ]
      );
      return;
    }
    router.push('/new-proposal' as any);
  };

  const getFilteredProposals = () => {
    if (!detailsType) return [];
    if (detailsType === 'enviadas') return proposals;
    if (detailsType === 'aguardando') {
      return proposals.filter((p) => ['aguardando', 'enviada', 'visualizada'].includes(p.status));
    }
    if (detailsType === 'fechadas') return proposals.filter((p) => p.status === 'fechada');
    if (detailsType === 'notificacoes') return proposals.filter((p) => p.status === 'visualizada');
    return [];
  };

  const filteredProposals = getFilteredProposals();
  const viewedProposalsCount = proposals.filter(
    (p) => p.status === 'visualizada' && !seenVisualizedIds.includes(p.id)
  ).length;

  const fetchData = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/');
        return;
      }

      const monthStart = startOfMonth();

      const [profRes, rowsRes, viewedRes, countRes, cfg] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        supabase
          .from('proposals')
          .select('*')
          .eq('user_id', user.id)
          .eq('is_archived', false)
          .neq('status', 'excluida')
          .gte('created_at', monthStart)
          .order('created_at', { ascending: false }),
        supabase
          .from('proposals')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'visualizada')
          .neq('status', 'excluida')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('proposals')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .gte('created_at', monthStart),
        fetchAppConfig(),
      ]);

      setAppConfig(cfg);
      let prof = profRes.data;
      if (!prof) {
        const { data: newProf } = await supabase
          .from('profiles')
          .upsert({ id: user.id })
          .select('*')
          .maybeSingle();
        prof = newProf;
      }

      setProfile(prof);
      if (prof?.owner_name) setUserName(prof.owner_name.split(' ')[0]);
      else if (user.email) setUserName(user.email.split('@')[0]);

      if (rowsRes.data) setProposals(rowsRes.data);
      setLastViewed(viewedRes.data ?? null);
      setTotalCreated(countRes.count || 0);
    } catch (e: any) {
      console.log('home fetch error:', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let isMounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      const user = session?.user;
      if (!user || !isMounted) return;
      channel = supabase
        .channel(`home-realtime-${user.id}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` },
          (payload) => {
            if (payload.new) setProfile(payload.new as any);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'proposals', filter: `user_id=eq.${user.id}` },
          () => {
            fetchData();
          }
        )
        .subscribe();
    });

    return () => {
      isMounted = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [fetchData]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const onRefresh = () => {
    setRefreshing(true);
    fetchData();
  };

  const handleArchive = async (id: string) => {
    const backup = proposals;
    setProposals((prev) => prev.filter((p) => p.id !== id));

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      setProposals(backup);
      return;
    }

    const { error } = await supabase
      .from('proposals')
      .update({ is_archived: true })
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      setProposals(backup);
      showAlert('Erro', 'Não foi possível arquivar.');
    }
  };

  const handleDelete = async (id: string) => {
    const backup = proposals;
    setProposals((prev) => prev.filter((p) => p.id !== id));

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      setProposals(backup);
      return;
    }

    const { error } = await supabase
      .from('proposals')
      .update({ status: 'excluida', is_archived: true })
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      setProposals(backup);
      showAlert('Erro', 'Não foi possível excluir.');
    }
  };

  const handleApprove = async (id: string) => {
    const backup = proposals;
    setProposals((prev) => prev.map((p) => (p.id === id ? { ...p, status: 'fechada' } : p)));

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      setProposals(backup);
      return;
    }

    const { error } = await supabase
      .from('proposals')
      .update({ status: 'fechada' })
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      setProposals(backup);
      showAlert('Erro', 'Não foi possível aprovar.');
      return;
    }
    setShowConfetti(true);
    setTimeout(() => setShowConfetti(false), 4000);
  };

  const openOptions = (item: any) => {
    setSelectedProposal(item);
    setOptionsModalVisible(true);
    closeSwipeables();
  };

  const renderRightActions = (item: any) => (
    <TouchableOpacity style={s.swipeBtn} onPress={() => openOptions(item)} activeOpacity={0.8}>
      <AppIcon name="settings" size={20} color="#fff" />
    </TouchableOpacity>
  );

  const total = proposals.length;
  const aguardando = proposals.filter((p) => ['aguardando', 'enviada', 'visualizada'].includes(p.status)).length;
  const aprovadas = proposals.filter((p) => p.status === 'fechada').length;
  const fechado = proposals
    .filter((p) => p.status === 'fechada')
    .reduce((sum, p) => sum + (Number(p.total_value ?? p.value) || 0), 0);
  const taxa = totalCreated > 0 ? Math.round((aprovadas / totalCreated) * 100) : 0;
  const restantes = Math.max(0, effectiveFreeLimit - totalCreated);

  if (profile?.is_suspended) {
    return (
      <View style={[s.container, { justifyContent: 'center', alignItems: 'center', padding: 28 }]}>
        <View
          style={{
            backgroundColor: C.white,
            borderRadius: 24,
            padding: 24,
            width: '100%',
            maxWidth: 420,
            borderWidth: 1,
            borderColor: C.borderSubtle,
            ...SHADOWS.card,
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: '800', color: C.redText, marginBottom: 8 }}>
            Conta suspensa temporariamente
          </Text>
          <Text style={{ fontSize: 14, color: C.muted, lineHeight: 20, marginBottom: 20 }}>
            Sua conta está temporariamente suspensa pela administração. Fale com o suporte para regularizar o acesso.
          </Text>
          <TouchableOpacity
            style={[s.btnPrimary, { marginBottom: 10 }]}
            onPress={() => openWhatsApp('Olá! Minha conta no Propoz foi suspensa e gostaria de suporte.', appConfig.support_whatsapp)}
          >
            <Text style={s.btnPrimaryTxt}>Falar com o Suporte</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={{ paddingVertical: 12, alignItems: 'center' }}
            onPress={async () => {
              await unregisterPushToken();
              await supabase.auth.signOut();
              router.replace('/');
            }}
          >
            <Text style={{ color: C.muted, fontWeight: '700' }}>Sair da conta</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <TouchableWithoutFeedback onPress={closeSwipeables}>
      <GestureHandlerRootView style={s.container}>
        <PremiumHeader radius={28} maxWidth={780}>
          <View style={s.headerTop}>
            <View>
              <Text style={s.greetLabel}>{greeting()}</Text>
              <Text style={s.greetName}>{userName || 'Técnico'}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <TouchableOpacity
                onPress={() => {
                  if (!proActive) {
                    if (Platform.OS === 'web') {
                      const goUpgrade =
                        typeof window !== 'undefined' &&
                        window.confirm(
                          'Assine o plano PRO para monitorar visualizações em tempo real. Ver Plano Pro?'
                        );
                      if (goUpgrade) router.push('/upgrade' as any);
                      return;
                    }
                    Alert.alert(
                      'Recurso PRO',
                      'Assine o plano PRO para monitorar as visualizações de propostas em tempo real.',
                      [
                        { text: 'Agora não', style: 'cancel' },
                        { text: 'Ver Plano Pro', onPress: () => router.push('/upgrade' as any) },
                      ]
                    );
                    return;
                  }
                  setDetailsType('notificacoes');
                  setDetailsModalVisible(true);
                  const newlySeen = proposals.filter((p) => p.status === 'visualizada').map((p) => p.id);
                  const combined = [...new Set([...seenVisualizedIds, ...newlySeen])];
                  setSeenVisualizedIds(combined);
                  AsyncStorage.setItem('seenVisualizedIds', JSON.stringify(combined));
                }}
                style={s.bellBtn}
                activeOpacity={0.75}
              >
                <AppIcon name="bell" size={20} color="#fff" />
                {viewedProposalsCount > 0 && (
                  <View style={s.bellBadge}>
                    <Text style={s.bellBadgeTxt}>{viewedProposalsCount}</Text>
                  </View>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={s.avatar}
                activeOpacity={0.75}
                onPress={() => router.replace('/profile' as any)}
              >
                {profile?.logo_url ? (
                  <Image
                    source={{ uri: profile.logo_url }}
                    style={{ width: '100%', height: '100%', borderRadius: 21 }}
                  />
                ) : (
                  <Text style={s.avatarTxt}>{userName ? userName.substring(0, 1).toUpperCase() : 'U'}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.metricsRow}>
            <TouchableOpacity
              style={s.metricCard}
              activeOpacity={0.82}
              onPress={() => {
                setDetailsType('enviadas');
                setDetailsModalVisible(true);
              }}
            >
              <Text style={s.metricVal}>{total}</Text>
              <Text style={s.metricLbl}>enviadas{'\n'}no mês</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.metricCard}
              activeOpacity={0.82}
              onPress={() => {
                setDetailsType('aguardando');
                setDetailsModalVisible(true);
              }}
            >
              <Text style={s.metricVal}>{aguardando}</Text>
              <Text style={s.metricLbl}>aguardando{'\n'}resposta</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.metricCard, s.metricLast]}
              activeOpacity={0.82}
              onPress={() => {
                setDetailsType('fechadas');
                setDetailsModalVisible(true);
              }}
            >
              <Text style={[s.metricVal, { color: '#86EFAC' }]}>{fmtCurrency(fechado)}</Text>
              <Text style={s.metricLbl}>fechado{'\n'}no mês</Text>
            </TouchableOpacity>
          </View>
        </PremiumHeader>

        {/* SCROLL */}
        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.blue} />}
          onScrollBeginDrag={closeSwipeables}
        >
          <ResponsiveContainer maxWidth={780}>
            {appConfig.global_banner_enabled && appConfig.global_banner_text.trim().length > 0 && (
              <TouchableOpacity
                style={s.globalBanner}
                activeOpacity={appConfig.global_banner_url ? 0.85 : 1}
                onPress={() => {
                  if (appConfig.global_banner_url) {
                    Linking.openURL(appConfig.global_banner_url).catch(() => {});
                  }
                }}
              >
                <View style={s.globalBannerIcon}>
                  <AppIcon name="info" size={15} color={C.blueLt} />
                </View>
                <Text style={s.globalBannerTxt}>{appConfig.global_banner_text}</Text>
                {appConfig.global_banner_url ? (
                  <Text style={s.globalBannerLink}>Abrir →</Text>
                ) : null}
              </TouchableOpacity>
            )}

            {lastViewed && proActive && (
              <TouchableOpacity
                style={s.alertCard}
                onPress={() => {
                  if (activeSwipeId) {
                    closeSwipeables();
                    return;
                  }
                  router.push(`/proposal/${lastViewed.id}` as any);
                }}
                activeOpacity={0.85}
              >
                <View style={s.alertIcon}>
                  <AppIcon name="eye" size={17} color="#fff" />
                </View>
                <View style={s.alertBody}>
                  <Text style={s.alertTitle} numberOfLines={1}>
                    {lastViewed.client_name} abriu sua proposta
                  </Text>
                  <Text style={s.alertSub}>
                    {formatRelativeTime(lastViewed.updated_at || lastViewed.created_at)} ·{' '}
                    <Text style={TABULAR_NUMS}>
                      R$ {Number(lastViewed.total_value ?? lastViewed.value).toLocaleString('pt-BR')}
                    </Text>{' '}
                    · Hora de agir!
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={C.orange} />
              </TouchableOpacity>
            )}

            {lastViewed && !proActive && (
              <TouchableOpacity
                style={s.alertCard}
                onPress={() => router.push('/upgrade' as any)}
                activeOpacity={0.85}
              >
                <View style={[s.alertIcon, { backgroundColor: C.grayBg }]}>
                  <AppIcon name="lock" size={17} color={C.muted} />
                </View>
                <View style={s.alertBody}>
                  <Text style={[s.alertTitle, { color: C.ink }]} numberOfLines={1}>
                    {lastViewed.client_name} abriu sua proposta
                  </Text>
                  <Text style={[s.alertSub, { color: C.blue, fontWeight: '700' }]}>
                    Exclusivo PRO · Assine para agir rápido
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={18} color={C.blue} />
              </TouchableOpacity>
            )}

            <TouchableOpacity style={s.btnPrimary} onPress={handleNewProposal} activeOpacity={0.88}>
              <AppIcon name="plus" size={19} color={C.white} />
              <Text style={s.btnPrimaryTxt}>Nova proposta</Text>
            </TouchableOpacity>

            <View style={s.sectionHead}>
              <Text style={s.sectionLbl}>Propostas recentes</Text>
              {proposals.length > 0 && (
                <TouchableOpacity onPress={() => router.replace('/proposals' as any)} activeOpacity={0.7}>
                  <Text style={s.sectionAction}>Ver todas →</Text>
                </TouchableOpacity>
              )}
            </View>

            {loading && !refreshing ? (
              <ProposalListSkeleton count={3} />
            ) : proposals.length === 0 ? (
              <View style={s.emptyWrap}>
                <View style={s.emptyIconBox}>
                  <AppIcon name="file-text" size={22} color={C.blue} />
                </View>
                <Text style={s.emptyTitle}>Nenhuma proposta este mês</Text>
                <Text style={s.emptyTxt}>Toque em “Nova proposta” acima para enviar seu próximo orçamento.</Text>
              </View>
            ) : (
              <View style={s.recentList}>
                {proposals.slice(0, 4).map((item) => {
                  const meta = getStatusMeta(item.status);
                  return (
                    <View key={item.id} style={s.swipeWrap}>
                      <ReanimatedSwipeable
                        ref={(ref) => {
                          swipeableRefs.current[item.id] = ref;
                        }}
                        onSwipeableWillOpen={() => {
                          if (openedRowIdRef.current && openedRowIdRef.current !== item.id) {
                            swipeableRefs.current[openedRowIdRef.current]?.close();
                          }
                          openedRowIdRef.current = item.id;
                          setActiveSwipeId(item.id);
                        }}
                        onSwipeableWillClose={() => {
                          if (openedRowIdRef.current === item.id) {
                            setActiveSwipeId(null);
                            openedRowIdRef.current = null;
                          }
                        }}
                        renderRightActions={() => renderRightActions(item)}
                      >
                        <TouchableOpacity
                          style={s.recentRow}
                          onPress={() => {
                            if (activeSwipeId && activeSwipeId !== item.id) {
                              closeSwipeables();
                              return;
                            }
                            router.push(`/proposal/${item.id}` as any);
                          }}
                          activeOpacity={0.92}
                        >
                          <View style={[s.statusStripe, { backgroundColor: meta.stripe }]} />
                          <View style={s.recentInner}>
                            <View style={[s.recentIconWrap, { backgroundColor: meta.iconBg }]}>
                              {statusIcon(item.status)}
                            </View>
                            <View style={s.recentInfo}>
                              <Text style={s.recentName} numberOfLines={1}>
                                {item.client_name}
                              </Text>
                              <Text style={s.recentMeta} numberOfLines={1}>
                                {item.service_type ?? 'Serviço'} ·{' '}
                                <Text style={[s.recentPrice, TABULAR_NUMS]}>
                                  R$ {Number(item.total_value ?? item.value).toLocaleString('pt-BR')}
                                </Text>
                              </Text>
                            </View>
                            <StatusBadge status={item.status} />
                          </View>
                        </TouchableOpacity>
                      </ReanimatedSwipeable>
                    </View>
                  );
                })}
              </View>
            )}

            <View style={s.statsRow}>
              <View style={s.statCard}>
                <Text style={s.statLbl}>Taxa fechamento</Text>
                <Text style={[s.statVal, TABULAR_NUMS]}>{taxa}%</Text>
                <Text style={s.statSub}>
                  {aprovadas} de {totalCreated} propostas
                </Text>
              </View>
              <TouchableOpacity
                style={[s.statCard, s.statLast]}
                activeOpacity={0.8}
                onPress={() => router.push('/upgrade' as any)}
              >
                <Text style={s.statLbl}>Propostas restantes</Text>
                <Text style={[s.statVal, TABULAR_NUMS, { color: C.orange }]}>
                  {proActive ? '∞' : restantes}
                  <Text style={s.statSlash}> {proActive ? '' : `/ ${effectiveFreeLimit}`}</Text>
                </Text>
                <Text style={[s.statSub, { color: C.orange, fontWeight: '700' }]}>
                  {proActive ? 'Plano Pro Ativo' : 'Free · Fazer upgrade →'}
                </Text>
              </TouchableOpacity>
            </View>
          </ResponsiveContainer>
        </ScrollView>

        <BottomNav active="home" />

        {/* MODAL DETALHES DE ESTATÍSTICAS */}
        <Modal
          visible={detailsModalVisible}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setDetailsModalVisible(false)}
        >
          <View style={s.bottomSheetOverlay}>
            <TouchableOpacity
              style={{ flex: 1 }}
              activeOpacity={1}
              onPress={() => setDetailsModalVisible(false)}
            />
            <View style={[s.bottomSheetContainer, isWide && s.bottomSheetWide]}>
              <View style={s.sheetHandle} />
              <View style={s.bottomSheetHeader}>
                <Text style={s.bottomSheetTitle}>
                  {detailsType === 'enviadas'
                    ? 'Propostas Enviadas'
                    : detailsType === 'aguardando'
                      ? 'Aguardando Resposta'
                      : detailsType === 'notificacoes'
                        ? 'Propostas Visualizadas'
                        : 'Orçamentos Fechados'}
                </Text>
                <TouchableOpacity onPress={() => setDetailsModalVisible(false)} style={s.closeBtnSheet}>
                  <AppIcon name="x" size={18} color={C.ink} />
                </TouchableOpacity>
              </View>

              {detailsType === 'fechadas' && (
                <View style={s.summaryBox}>
                  <Text style={s.summaryLabel}>Total Fechado no Mês</Text>
                  <Text style={[s.summaryValue, TABULAR_NUMS]}>
                    R${' '}
                    {filteredProposals
                      .reduce((sum, p) => sum + (Number(p.total_value ?? p.value) || 0), 0)
                      .toLocaleString('pt-BR')}
                  </Text>
                </View>
              )}

              <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
                {filteredProposals.length === 0 ? (
                  <Text style={s.emptyDetailsTxt}>Nenhuma proposta encontrada.</Text>
                ) : (
                  filteredProposals.map((item) => {
                    const val = Number(item.total_value ?? item.value) || 0;
                    const isFechada = item.status === 'fechada';
                    return (
                      <TouchableOpacity
                        key={item.id}
                        style={s.detailRow}
                        activeOpacity={0.75}
                        onPress={() => {
                          setDetailsModalVisible(false);
                          router.push(`/proposal/${item.id}` as any);
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={s.detailName} numberOfLines={1}>
                            {item.client_name}
                          </Text>
                          <Text style={s.detailStatus}>{tagLabel(item.status)}</Text>
                        </View>
                        <Text
                          style={[
                            s.detailValue,
                            TABULAR_NUMS,
                            isFechada && { color: C.green, fontWeight: '800' },
                          ]}
                        >
                          R$ {val.toLocaleString('pt-BR')}
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            </View>
          </View>
        </Modal>

        {/* MODAL OPÇÕES DA PROPOSTA */}
        <Modal
          visible={optionsModalVisible}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setOptionsModalVisible(false)}
        >
          <View style={s.bottomSheetOverlay}>
            <TouchableOpacity
              style={{ flex: 1 }}
              activeOpacity={1}
              onPress={() => setOptionsModalVisible(false)}
            />
            <View
              style={[
                s.bottomSheetContainer,
                isWide && s.bottomSheetWide,
                { minHeight: 0, paddingBottom: Platform.OS === 'ios' ? 40 : 24, padding: 18 },
              ]}
            >
              <View style={s.sheetHandle} />

              <TouchableOpacity
                style={s.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) handleApprove(selectedProposal.id);
                }}
              >
                <Text style={[s.optionText, { color: C.greenText }]}>Marcar aprovada</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) router.push(`/edit-proposal/${selectedProposal.id}` as any);
                }}
              >
                <Text style={s.optionText}>Editar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) exportProposalPdf(selectedProposal, profile);
                }}
              >
                <Text style={s.optionText}>Exportar PDF</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) {
                    Share.share({
                      message: buildProposalShareMessage(selectedProposal, profile),
                    });
                  }
                }}
              >
                <Text style={s.optionText}>Compartilhar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) handleArchive(selectedProposal.id);
                }}
              >
                <Text style={s.optionText}>Arquivar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) handleDelete(selectedProposal.id);
                }}
              >
                <Text style={[s.optionText, { color: C.redText }]}>Excluir</Text>
              </TouchableOpacity>

              <View style={{ height: 1, backgroundColor: C.borderDark, marginVertical: 8 }} />

              <TouchableOpacity style={s.optionRow} onPress={() => setOptionsModalVisible(false)}>
                <Text style={[s.optionText, { color: C.subtle, textAlign: 'center', width: '100%' }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {showConfetti && (
          <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999 }]} pointerEvents="none">
            <ConfettiCannon
              count={200}
              origin={{ x: Dimensions.get('window').width / 2, y: -20 }}
              fallSpeed={2500}
              autoStart={true}
              fadeOut={true}
            />
          </View>
        )}
      </GestureHandlerRootView>
    </TouchableWithoutFeedback>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  greetLabel: {
    fontSize: 11,
    color: C.blueA65,
    marginBottom: 2,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  greetName: {
    fontSize: 24,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.4,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    backgroundColor: C.orange,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: C.navy,
  },
  bellBadgeTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.glassFill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: C.glassBorder,
    overflow: 'hidden',
  },
  avatarTxt: { fontSize: 16, fontWeight: '800', color: C.white },
  metricsRow: { flexDirection: 'row', gap: 8 },
  metricCard: {
    flex: 1,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  metricLast: { marginRight: 0 },
  metricVal: {
    fontSize: 20,
    fontWeight: '800',
    color: C.white,
    marginBottom: 3,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
    ...TABULAR_NUMS,
  },
  metricLbl: { fontSize: 11, color: C.blueA65, lineHeight: 14, fontWeight: '500' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 40 },
  globalBanner: {
    backgroundColor: C.navy,
    borderRadius: 14,
    padding: 13,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    ...SHADOWS.cardSubtle,
  },
  globalBannerIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  globalBannerTxt: { flex: 1, color: '#F8FAFC', fontSize: 12, fontWeight: '600', lineHeight: 17 },
  globalBannerLink: { color: C.blueLt, fontSize: 12, fontWeight: '800' },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.orangeBg,
    borderWidth: 1,
    borderColor: C.orangeBdr,
    borderLeftWidth: 4,
    borderLeftColor: C.orange,
    borderRadius: 16,
    padding: 12,
    marginBottom: 16,
    ...SHADOWS.cardSubtle,
  },
  alertIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: C.orange,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
  },
  alertBody: { flex: 1, marginRight: 6 },
  alertTitle: { fontSize: 13, fontWeight: '800', color: C.orangeTitle },
  alertSub: { fontSize: 12, color: C.orangeSub, marginTop: 2 },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.blue,
    borderRadius: 16,
    paddingVertical: 16,
    marginBottom: 22,
    ...SHADOWS.primaryBtn,
  },
  btnPrimaryTxt: { fontSize: 16, fontWeight: '700', color: C.white, marginLeft: 8 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionLbl: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
  },
  sectionAction: {
    fontSize: 12,
    fontWeight: '700',
    color: C.blue,
  },
  recentList: { marginBottom: 16 },
  swipeWrap: { marginBottom: 10, overflow: 'hidden', borderRadius: 16 },
  recentRow: {
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 16,
    backgroundColor: C.white,
    position: 'relative',
    overflow: 'hidden',
    ...SHADOWS.cardSubtle,
  },
  statusStripe: {
    position: 'absolute',
    left: 0,
    top: 10,
    bottom: 10,
    width: 3.5,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
  },
  recentInner: { flexDirection: 'row', alignItems: 'center', padding: 13, paddingLeft: 16 },
  recentIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  recentInfo: { flex: 1, paddingRight: 8 },
  recentName: { fontSize: 14, fontWeight: '700', color: C.ink },
  recentMeta: { fontSize: 12, color: C.muted, marginTop: 2 },
  recentPrice: { color: C.ink, fontWeight: '700' },
  swipeBtn: {
    backgroundColor: C.blue,
    width: 65,
    height: '100%',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  statCard: {
    flex: 1,
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    ...SHADOWS.card,
  },
  statLast: { marginRight: 0 },
  statLbl: {
    fontSize: 10,
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 4,
    fontWeight: '800',
  },
  statVal: {
    fontSize: 23,
    fontWeight: '800',
    color: C.ink,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  statSlash: { fontSize: 13, color: C.subtle, fontWeight: '500' },
  statSub: { fontSize: 11, color: C.muted, marginTop: 4 },
  emptyWrap: {
    paddingVertical: 28,
    paddingHorizontal: 20,
    alignItems: 'center',
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    marginBottom: 16,
    ...SHADOWS.cardSubtle,
  },
  emptyIconBox: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: C.blueBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: C.ink, marginBottom: 4 },
  emptyTxt: { color: C.muted, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  bottomSheetOverlay: { flex: 1, backgroundColor: 'rgba(13,22,38,0.55)', justifyContent: 'flex-end' },
  bottomSheetContainer: {
    backgroundColor: C.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingTop: 14,
    maxHeight: '80%',
    minHeight: '45%',
  },
  bottomSheetWide: {
    maxWidth: 620,
    width: '100%',
    alignSelf: 'center',
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.borderDark,
    alignSelf: 'center',
    marginBottom: 14,
  },
  bottomSheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  bottomSheetTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  closeBtnSheet: { padding: 7, backgroundColor: C.surface, borderRadius: 20 },
  emptyDetailsTxt: { color: C.muted, fontSize: 14, textAlign: 'center', marginTop: 20 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  detailName: { fontSize: 15, fontWeight: '700', color: C.ink, marginBottom: 2 },
  detailStatus: { fontSize: 12, color: C.muted, fontWeight: '500' },
  detailValue: { fontSize: 15, fontWeight: '700', color: C.ink },
  summaryBox: {
    backgroundColor: C.greenBg,
    padding: 16,
    borderRadius: 16,
    marginBottom: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: C.greenBorder,
  },
  summaryLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.greenText,
    textTransform: 'uppercase',
    marginBottom: 4,
    letterSpacing: 0.6,
  },
  summaryValue: { fontSize: 24, fontWeight: '800', color: C.green },
  optionRow: { paddingVertical: 14, paddingHorizontal: 12 },
  optionText: { fontSize: 16, fontWeight: '600', color: C.ink },
});
