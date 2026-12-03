import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  LayoutAnimation,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  UIManager,
  useWindowDimensions,
  View,
} from 'react-native';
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
  buildProposalWhatsappMessage,
  exportProposalPdf,
  formatRelativeTime,
  getValidityStatus,
  isProActive,
  openWhatsApp,
  showAlert,
} from '../lib/helpers';
import { supabase } from '../lib/supabase';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type StatusFilter = 'all' | 'aguardando' | 'visualizada' | 'fechada' | 'recusada';

const STATUS_CHIPS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'aguardando', label: 'Aguardando' },
  { key: 'visualizada', label: 'Visualizadas' },
  { key: 'fechada', label: 'Aprovadas' },
  { key: 'recusada', label: 'Recusadas' },
];

export default function ProposalsTab() {
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  const [proposals, setProposals] = useState<any[]>([]);
  const [clientsPhoneMap, setClientsPhoneMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [profile, setProfile] = useState<any>(null);
  const [appConfig, setAppConfig] = useState<AppGlobalConfig>(DEFAULT_APP_CONFIG);

  const swipeableRefs = useRef<Record<string, SwipeableMethods | null>>({});
  const openedRowIdRef = useRef<string | null>(null);
  const [activeSwipeId, setActiveSwipeId] = useState<string | null>(null);
  const [optionsModalVisible, setOptionsModalVisible] = useState(false);
  const [selectedProposal, setSelectedProposal] = useState<any>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [filterMode, setFilterMode] = useState<'geral' | 'clients'>('geral');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const proActive = isProActive(profile);

  const closeSwipeables = useCallback(() => {
    const openedId = openedRowIdRef.current;
    if (openedId && swipeableRefs.current[openedId]) {
      swipeableRefs.current[openedId]?.close();
    }
    openedRowIdRef.current = null;
    setActiveSwipeId(null);
  }, []);

  const fetchProposals = useCallback(async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/');
        return;
      }

      const [profileRes, proposalsRes, clientsRes, cfg] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        supabase
          .from('proposals')
          .select('*')
          .eq('user_id', user.id)
          .neq('status', 'excluida')
          .eq('is_archived', false)
          .order('created_at', { ascending: false }),
        supabase.from('clients').select('id, phone').eq('user_id', user.id),
        fetchAppConfig(),
      ]);

      setAppConfig(cfg);
      if (profileRes.data) setProfile(profileRes.data);
      if (proposalsRes.data) setProposals(proposalsRes.data);
      if (clientsRes.data) {
        const phoneMap: Record<string, string> = {};
        clientsRes.data.forEach((c: any) => {
          if (c.id && c.phone) phoneMap[c.id] = c.phone;
        });
        setClientsPhoneMap(phoneMap);
      }
    } catch (error: any) {
      console.log('Erro ao carregar:', error.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchProposals();
    }, [fetchProposals])
  );

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let isMounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      const user = session?.user;
      if (!user || !isMounted) return;
      channel = supabase
        .channel(`proposals-live-${user.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'proposals', filter: `user_id=eq.${user.id}` },
          () => {
            fetchProposals();
          }
        )
        .subscribe();
    });

    return () => {
      isMounted = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [fetchProposals]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchProposals();
  };

  const toggleExpand = (id: string) => {
    if (activeSwipeId) {
      closeSwipeables();
      return;
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedId((prev) => (prev === id ? null : id));
  };

  const effectiveFreeLimit = getEffectiveFreeLimit(profile, appConfig);

  const handleNewProposal = () => {
    if (!proActive) {
      const startOfMonth = new Date();
      startOfMonth.setDate(1);
      startOfMonth.setHours(0, 0, 0, 0);
      const propostasEsteMes = proposals.filter((p) => new Date(p.created_at) >= startOfMonth).length;

      if (propostasEsteMes >= effectiveFreeLimit) {
        if (Platform.OS === 'web') {
          const goUpgrade =
            typeof window !== 'undefined' &&
            window.confirm(
              `Você atingiu o limite de ${effectiveFreeLimit} propostas mensais do plano Free. Deseja ver o plano Pro?`
            );
          if (goUpgrade) router.push('/upgrade' as any);
          return;
        }
        showAlert(
          'Limite Atingido',
          `Você atingiu o limite de ${effectiveFreeLimit} propostas mensais do plano Free. Faça o upgrade para continuar enviando.`
        );
        router.push('/upgrade' as any);
        return;
      }
    }

    router.push('/new-proposal' as any);
  };

  const handleArchive = async (id: string) => {
    const backup = proposals;
    setProposals((prev) => prev.filter((p) => p.id !== id));
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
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

  const confirmDelete = async () => {
    const id = deleteConfirmId;
    if (!id) return;
    setDeleteConfirmId(null);

    const backup = proposals;
    setProposals((prev) => prev.filter((p) => p.id !== id));
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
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

  const handleStatusChange = async (id: string, nextStatus: 'fechada' | 'recusada') => {
    const backup = proposals;
    setProposals((prev) => prev.map((p) => (p.id === id ? { ...p, status: nextStatus } : p)));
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
      .update({ status: nextStatus })
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      setProposals(backup);
      showAlert('Erro', 'Não foi possível atualizar o status.');
    } else if (nextStatus === 'fechada') {
      showAlert('Aprovada!', 'Proposta marcada como aprovada com sucesso.');
    }
  };

  const handleDuplicate = async (item: any) => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;

      const copyPayload: Record<string, any> = {
        user_id: user.id,
        client_name: `${item.client_name} (Cópia)`,
        client_id: item.client_id || null,
        items: item.items || [],
        value: Number(item.value) || 0,
        status: 'enviada',
        is_archived: false,
        payment_method: item.payment_method || 'PIX / À vista',
        warranty: item.warranty || '',
        execution_time: item.execution_time || 'Imediato',
        notes: item.notes || '',
        service_type: item.service_type || 'Serviço',
      };

      let { data: newProp, error } = await supabase
        .from('proposals')
        .insert([{ ...copyPayload, validity: item.validity || '7 dias' }])
        .select('*')
        .single();

      if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('validity'))) {
        const retry = await supabase.from('proposals').insert([copyPayload]).select('*').single();
        newProp = retry.data;
        error = retry.error;
      }

      if (error) throw error;
      if (newProp) {
        setProposals((prev) => [newProp, ...prev]);
        router.push(`/edit-proposal/${newProp.id}` as any);
      }
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Não foi possível duplicar a proposta.');
    }
  };

  const openOptions = (item: any) => {
    setSelectedProposal(item);
    setOptionsModalVisible(true);
    closeSwipeables();
  };

  const renderRightActions = (item: any) => (
    <TouchableOpacity style={styles.swipeBtn} onPress={() => openOptions(item)} activeOpacity={0.8}>
      <AppIcon name="settings" size={20} color="#fff" />
    </TouchableOpacity>
  );

  const filteredProposals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return proposals.filter((p) => {
      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'aguardando'
          ? p.status === 'aguardando' || p.status === 'enviada'
          : p.status === statusFilter);
      const matchesQuery =
        !q ||
        String(p.client_name || '').toLowerCase().includes(q) ||
        String(p.service_type || '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [proposals, searchQuery, statusFilter]);

  const groupedClients = useMemo(() => {
    const grouped: Record<string, any[]> = {};
    filteredProposals.forEach((p) => {
      const key = p.client_name || 'Sem nome';
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push(p);
    });
    return Object.keys(grouped)
      .sort((a, b) => a.localeCompare(b))
      .map((clientKey) => ({ clientKey, items: grouped[clientKey] }));
  }, [filteredProposals]);

  const totalEnviadas = proposals.length;
  const totalAprovadas = proposals.filter((p) => p.status === 'fechada').length;
  const totalVisualizadas = proposals.filter((p) => p.status === 'visualizada').length;

  const getFollowUpStage = (item: any) => {
    const baseDate = item?.updated_at || item?.created_at;
    if (!baseDate) return { key: 'now', hoursSince: 0 };

    const diffMs = Date.now() - new Date(baseDate).getTime();
    const hoursSince = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60)));

    if (hoursSince < 6) return { key: 'now', hoursSince };
    if (hoursSince < 24) return { key: 'today', hoursSince };
    if (hoursSince < 72) return { key: 'soon', hoursSince };
    return { key: 'late', hoursSince };
  };

  const getFollowUpMeta = (item: any) => {
    const { key, hoursSince } = getFollowUpStage(item);

    if (key === 'now') {
      return {
        alertText: 'Visualizada há pouco — aguarde um pouco antes de cobrar.',
        urgencyLabel: 'Aguardando momento ideal',
        suggestion:
          'Oi, tudo bem? Vi que você recebeu minha proposta 😊 Se quiser, te explico rapidamente os itens e as opções para avançarmos.',
        footerHint: 'Melhor janela: em algumas horas',
      };
    }

    if (key === 'today') {
      return {
        alertText: `Visualizada há ${hoursSince}h — bom momento para retomar.`,
        urgencyLabel: 'Cobrar hoje',
        suggestion:
          'Oi! Passando para saber se conseguiu analisar a proposta. Posso te ajudar com qualquer dúvida para facilitar sua decisão?',
        footerHint: 'Janela recomendada: agora',
      };
    }

    if (key === 'soon') {
      return {
        alertText: `Sem retorno há ${Math.floor(hoursSince / 24)} dia(s) — follow-up recomendado.`,
        urgencyLabel: 'Cobrar agora',
        suggestion:
          'Oi! Retomando nosso contato sobre a proposta. Se fizer sentido, posso ajustar algum item para encaixar melhor no que você precisa.',
        footerHint: 'Prioridade alta',
      };
    }

    return {
      alertText: `Sem retorno há ${Math.floor(hoursSince / 24)}+ dias — alto risco de esfriar.`,
      urgencyLabel: 'Urgente',
      suggestion:
        'Oi! Último lembrete sobre a proposta 😊 Ainda tenho disponibilidade para te atender. Quer que eu reserve essa condição para você?',
      footerHint: 'Ação imediata',
    };
  };

  const sendWhatsApp = (item: any) => {
    const isVisualizada = item?.status === 'visualizada';
    const followUp = getFollowUpMeta(item);
    const intro = isVisualizada ? followUp.suggestion : undefined;
    const message = buildProposalWhatsappMessage(item, profile, intro);
    const clientPhone = item?.client_id ? clientsPhoneMap[item.client_id] : undefined;
    openWhatsApp(message, clientPhone);
  };

  const renderProposalCard = ({ item }: { item: any }) => {
    const meta = getStatusMeta(item.status);
    const isExpanded = expandedId === item.id;
    const isVisualizada = item.status === 'visualizada';
    const isAprovada = item.status === 'fechada';
    const relativeStr = formatRelativeTime(item.updated_at || item.created_at);
    const validityInfo = getValidityStatus(item.created_at, item.validity);

    return (
      <View style={[styles.swipeWrap, isWide && styles.wideItem]}>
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
            if (expandedId === item.id) setExpandedId(null);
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
            style={[styles.proposalCard, isExpanded && styles.proposalCardActive]}
            onPress={() => toggleExpand(item.id)}
            activeOpacity={0.92}
          >
            <View style={[styles.statusStripe, { backgroundColor: meta.stripe }]} />
            <View style={styles.proposalHead}>
              <View style={styles.proposalTopRow}>
                <Text style={styles.proposalClient} numberOfLines={1}>
                  {item.client_name}
                </Text>
                <StatusBadge status={item.status} uppercase />
              </View>

              {isExpanded && (
                <View style={styles.expandedContent}>
                  {isVisualizada && proActive && (
                    <View style={styles.followupAlert}>
                      <AppIcon name="clock" size={14} color={C.blue} />
                      <Text style={styles.followupAlertText}>{getFollowUpMeta(item).alertText}</Text>
                    </View>
                  )}
                  {isVisualizada && !proActive && (
                    <TouchableOpacity
                      style={[
                        styles.followupAlert,
                        {
                          backgroundColor: C.grayBg,
                          borderColor: C.borderDark,
                          borderWidth: 1,
                          padding: 10,
                          borderRadius: 10,
                        },
                      ]}
                      activeOpacity={0.8}
                      onPress={() => router.push('/upgrade' as any)}
                    >
                      <AppIcon name="lock" size={14} color={C.muted} />
                      <Text style={[styles.followupAlertText, { color: C.muted }]}>
                        Alerta de visualização exclusivo PRO
                      </Text>
                    </TouchableOpacity>
                  )}

                  <View style={styles.detailsRow}>
                    <View style={styles.detailChip}>
                      <AppIcon name="credit-card" size={12} color={C.muted} />
                      <Text style={styles.detailsText}>{item.payment_method || 'PIX / À vista'}</Text>
                    </View>
                    <View style={styles.detailChip}>
                      <AppIcon name="calendar" size={12} color={C.muted} />
                      <Text style={styles.detailsText}>Validade: {item.validity || '7 dias'}</Text>
                    </View>
                  </View>

                  <View style={styles.itemsList}>
                    <Text style={styles.itemsTitle}>ITENS COBRADOS</Text>
                    {item.items?.map((sub: any, i: number) => {
                      const lineTotal = (Number(sub.price) || 0) * (Number(sub.qty) || 1);
                      const isDisc = Boolean(sub.isDiscount || lineTotal < 0);
                      return (
                        <View key={i} style={styles.itemLine}>
                          <Text style={[styles.itemLineName, isDisc && { color: C.greenText }]}>
                            {isDisc ? sub.name : `${sub.qty}x ${sub.name}`}
                          </Text>
                          <Text style={[styles.itemLinePrice, TABULAR_NUMS, isDisc && { color: C.greenText }]}>
                            {isDisc
                              ? `- R$ ${Math.abs(lineTotal).toLocaleString('pt-BR')}`
                              : `R$ ${lineTotal.toLocaleString('pt-BR')}`}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {proActive ? (
                    <View style={styles.followupBox}>
                      <Text style={styles.followupBoxTitle}>
                        {getFollowUpMeta(item).urgencyLabel} · Sugestão de mensagem:
                      </Text>
                      <Text style={styles.followupBoxMsg}>{getFollowUpMeta(item).suggestion}</Text>
                      <Text style={styles.followupHint}>{getFollowUpMeta(item).footerHint}</Text>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={[
                        styles.followupBox,
                        { backgroundColor: C.surface, borderWidth: 1, borderColor: C.borderDark },
                      ]}
                      activeOpacity={0.9}
                      onPress={() => router.push('/upgrade' as any)}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <AppIcon name="lock" size={13} color={C.muted} />
                        <Text style={[styles.followupBoxTitle, { color: C.muted, marginBottom: 0 }]}>
                          SUGESTÃO INTELIGENTE
                        </Text>
                      </View>
                      <Text style={[styles.followupBoxMsg, { color: C.muted }]}>
                        Assine o plano PRO para ter roteiros de mensagens exatos para fechamento.
                      </Text>
                    </TouchableOpacity>
                  )}

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.btnSmGreen}
                      activeOpacity={0.85}
                      onPress={() => sendWhatsApp(item)}
                    >
                      <Text style={styles.btnSmGreenText}>Enviar no WhatsApp</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.btnSmOutline}
                      activeOpacity={0.8}
                      onPress={() => router.push(`/proposal/${item.id}` as any)}
                    >
                      <Text style={styles.btnSmOutlineText}>Detalhes</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.btnSmOptions}
                      activeOpacity={0.8}
                      onPress={() => openOptions(item)}
                    >
                      <AppIcon name="more-horizontal" size={16} color={C.muted} />
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {!isExpanded && (
                <View style={styles.proposalBottomRow}>
                  <Text style={styles.proposalMeta} numberOfLines={1}>
                    <Text style={[styles.totalValueGreenList, TABULAR_NUMS]}>
                      R$ {Number(item.value).toLocaleString('pt-BR')}
                    </Text>
                    <Text style={{ color: C.muted }}> · {item.service_type ?? 'Serviço'}</Text>
                  </Text>
                  <Text style={styles.proposalStatusSub}>
                    {isAprovada ? (
                      <Text style={{ color: C.greenText, fontWeight: '700' }}>Fechado!</Text>
                    ) : (
                      relativeStr
                    )}
                  </Text>
                </View>
              )}
            </View>

            {isExpanded && (
              <View style={styles.proposalFoot}>
                <Text style={styles.footTextMain}>
                  <Text style={styles.totalLabel}>Total: </Text>
                  <Text style={[styles.totalValueGreen, TABULAR_NUMS]}>
                    R$ {Number(item.value).toLocaleString('pt-BR')}
                  </Text>
                </Text>
                <Text style={[styles.footTextSub, validityInfo.isExpired && { color: C.redText }]}>
                  {validityInfo.label}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </ReanimatedSwipeable>
      </View>
    );
  };

  return (
    <TouchableWithoutFeedback onPress={closeSwipeables}>
      <GestureHandlerRootView style={styles.container}>
        <PremiumHeader radius={28} maxWidth={780} style={{ paddingBottom: 16 }}>
          <View style={styles.headerRow}>
            <Text style={styles.headerTitle}>Minhas propostas</Text>
            <TouchableOpacity style={styles.btnNew} onPress={handleNewProposal} activeOpacity={0.85}>
              <AppIcon name="plus" size={14} color={C.white} />
              <Text style={styles.btnNewText}>Nova</Text>
            </TouchableOpacity>
          </View>

          {proposals.length > 0 && (
            <>
              <View style={styles.searchBar}>
                <AppIcon name="search" size={15} color="rgba(255,255,255,0.72)" />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Buscar por cliente ou serviço..."
                  placeholderTextColor="rgba(255,255,255,0.62)"
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Limpar</Text>
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginTop: 10 }}
                contentContainerStyle={{ gap: 6 }}
              >
                {STATUS_CHIPS.map((chip) => {
                  const active = statusFilter === chip.key;
                  return (
                    <TouchableOpacity
                      key={chip.key}
                      style={[styles.statusChip, active && styles.statusChipActive]}
                      onPress={() => setStatusFilter(chip.key)}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.statusChipTxt, active && styles.statusChipTxtActive]}>
                        {chip.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </>
          )}

          <View style={styles.filterBar}>
            <TouchableOpacity
              style={[styles.filterBtn, filterMode === 'geral' && styles.filterBtnActive]}
              onPress={() => setFilterMode('geral')}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterBtnTxt, filterMode === 'geral' && styles.filterBtnTxtActive]}>
                Geral
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.filterBtn, filterMode === 'clients' && styles.filterBtnActive]}
              onPress={() => setFilterMode('clients')}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterBtnTxt, filterMode === 'clients' && styles.filterBtnTxtActive]}>
                Por Cliente
              </Text>
            </TouchableOpacity>
          </View>
        </PremiumHeader>

        {loading && !refreshing ? (
          <View style={{ flex: 1, paddingHorizontal: 16, paddingTop: 18 }}>
            <ResponsiveContainer maxWidth={780}>
              <ProposalListSkeleton count={4} />
            </ResponsiveContainer>
          </View>
        ) : proposals.length === 0 ? (
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.emptyBodyContent}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.blue} />}
          >
            <ResponsiveContainer maxWidth={560}>
              <View style={styles.emptyStateContainer}>
                <View style={styles.emptyIconCard}>
                  <AppIcon name="file-text" size={30} color={C.blue} />
                </View>
                <Text style={styles.emptyStateTitle}>Nenhuma proposta ainda</Text>
                <Text style={styles.emptyStateSub}>
                  Crie sua primeira proposta em menos de 2 minutos e envie direto pelo WhatsApp.
                </Text>

                <View style={styles.howItWorksCard}>
                  <Text style={styles.howItWorksTitle}>COMO FUNCIONA</Text>
                  <View style={styles.stepRow}>
                    <View style={styles.stepNum}>
                      <Text style={styles.stepNumTxt}>1</Text>
                    </View>
                    <Text style={styles.stepText}>Selecione os serviços do seu catálogo</Text>
                  </View>
                  <View style={styles.stepRow}>
                    <View style={styles.stepNum}>
                      <Text style={styles.stepNumTxt}>2</Text>
                    </View>
                    <Text style={styles.stepText}>Digite o nome do cliente</Text>
                  </View>
                  <View style={styles.stepRow}>
                    <View style={styles.stepNum}>
                      <Text style={styles.stepNumTxt}>3</Text>
                    </View>
                    <Text style={styles.stepText}>Envie pelo WhatsApp em 1 toque</Text>
                  </View>
                  <View style={[styles.stepRow, { marginBottom: 0 }]}>
                    <View style={styles.stepNum}>
                      <Text style={styles.stepNumTxt}>4</Text>
                    </View>
                    <Text style={styles.stepText}>Saiba quando o cliente abriu e feche mais</Text>
                  </View>
                </View>

                <TouchableOpacity style={styles.btnPrimaryLarge} onPress={handleNewProposal} activeOpacity={0.88}>
                  <AppIcon name="plus" color={C.white} size={20} />
                  <Text style={styles.btnPrimaryLargeText}>Criar primeira proposta</Text>
                </TouchableOpacity>

                <View style={styles.freeAlert}>
                  <AppIcon name="clock" size={16} color={C.blue} />
                  <Text style={styles.freeAlertText}>
                    Você tem{' '}
                    <Text style={{ fontWeight: '700' }}>
                      {proActive ? 'propostas ilimitadas' : `${effectiveFreeLimit} propostas grátis`}
                    </Text>{' '}
                    este mês.
                  </Text>
                </View>
              </View>
            </ResponsiveContainer>
          </ScrollView>
        ) : filterMode === 'clients' ? (
          <FlatList
            data={groupedClients}
            keyExtractor={(group) => group.clientKey}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            onScrollBeginDrag={closeSwipeables}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.blue} />}
            ListEmptyComponent={
              <View style={[styles.emptyFilterBox, isWide && styles.wideItem]}>
                <Text style={styles.emptyFilterTxt}>Nenhuma proposta encontrada para este filtro.</Text>
              </View>
            }
            renderItem={({ item: group }) => (
              <View style={[{ marginBottom: 20 }, isWide && styles.wideItem]}>
                <View style={styles.clientGroupHeader}>
                  <View style={styles.clientGroupAvatar}>
                    <Text style={styles.clientGroupAvatarTxt}>
                      {group.clientKey.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.clientGroupName}>{group.clientKey}</Text>
                  <View style={styles.clientGroupBadge}>
                    <Text style={styles.clientGroupBadgeTxt}>{group.items.length}</Text>
                  </View>
                </View>
                {group.items.map((prop) => {
                  const meta = getStatusMeta(prop.status);
                  const isAprovada = prop.status === 'fechada';
                  return (
                    <View key={prop.id} style={styles.swipeWrap}>
                      <TouchableOpacity
                        style={styles.proposalCard}
                        onPress={() => {
                          if (activeSwipeId) {
                            closeSwipeables();
                            return;
                          }
                          router.push(`/proposal/${prop.id}` as any);
                        }}
                        activeOpacity={0.92}
                      >
                        <View style={[styles.statusStripe, { backgroundColor: meta.stripe }]} />
                        <View style={styles.proposalHead}>
                          <View style={styles.proposalTopRow}>
                            <Text style={styles.proposalClient} numberOfLines={1}>
                              {prop.client_name}
                            </Text>
                            <StatusBadge status={prop.status} uppercase />
                          </View>
                          <View style={styles.proposalBottomRow}>
                            <Text style={styles.proposalMeta} numberOfLines={1}>
                              <Text style={[styles.totalValueGreenList, TABULAR_NUMS]}>
                                R$ {Number(prop.value).toLocaleString('pt-BR')}
                              </Text>
                              <Text style={{ color: C.muted }}> · {prop.service_type ?? 'Serviço'}</Text>
                            </Text>
                            <Text style={styles.proposalStatusSub}>
                              {isAprovada ? (
                                <Text style={{ color: C.greenText, fontWeight: '700' }}>Fechado!</Text>
                              ) : (
                                formatRelativeTime(prop.updated_at || prop.created_at)
                              )}
                            </Text>
                          </View>
                        </View>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </View>
            )}
          />
        ) : (
          <FlatList
            data={filteredProposals}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderProposalCard}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
            onScrollBeginDrag={closeSwipeables}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.blue} />}
            ListEmptyComponent={
              <View style={[styles.emptyFilterBox, isWide && styles.wideItem]}>
                <Text style={styles.emptyFilterTxt}>Nenhuma proposta encontrada para este filtro.</Text>
              </View>
            }
          />
        )}

        <View style={styles.metricsFooter}>
          <View style={[styles.metricsFooterInner, isWide && styles.wideItem]}>
            <View style={styles.metricFooterItem}>
              <Text style={[styles.metricFooterVal, TABULAR_NUMS]}>{totalEnviadas}</Text>
              <Text style={styles.metricFooterLbl}>enviadas</Text>
            </View>
            <View style={styles.metricFooterDivider} />
            <View style={styles.metricFooterItem}>
              <Text style={[styles.metricFooterVal, TABULAR_NUMS, { color: C.blue }]}>{totalVisualizadas}</Text>
              <Text style={styles.metricFooterLbl}>visualizadas</Text>
            </View>
            <View style={styles.metricFooterDivider} />
            <View style={styles.metricFooterItem}>
              <Text style={[styles.metricFooterVal, TABULAR_NUMS, { color: C.green }]}>{totalAprovadas}</Text>
              <Text style={styles.metricFooterLbl}>aprovadas</Text>
            </View>
          </View>
        </View>

        <BottomNav active="proposals" />

        {/* MODAL OPÇÕES DA PROPOSTA */}
        <Modal
          visible={optionsModalVisible}
          animationType="slide"
          transparent={true}
          onRequestClose={() => setOptionsModalVisible(false)}
        >
          <View style={styles.bottomSheetOverlay}>
            <TouchableOpacity
              style={{ flex: 1 }}
              activeOpacity={1}
              onPress={() => setOptionsModalVisible(false)}
            />
            <View
              style={[
                styles.bottomSheetContainer,
                isWide && styles.bottomSheetWide,
                { paddingBottom: Platform.OS === 'ios' ? 40 : 24, padding: 18 },
              ]}
            >
              <View style={{ marginBottom: 14, alignItems: 'center' }}>
                <View style={{ width: 40, height: 4, backgroundColor: C.borderDark, borderRadius: 2 }} />
              </View>

              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) handleStatusChange(selectedProposal.id, 'fechada');
                }}
              >
                <Text style={[styles.optionText, { color: C.greenText }]}>Marcar como aprovada</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) router.push(`/edit-proposal/${selectedProposal.id}` as any);
                }}
              >
                <Text style={styles.optionText}>Editar orçamento</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) handleDuplicate(selectedProposal);
                }}
              >
                <Text style={[styles.optionText, { color: C.blue }]}>Duplicar proposta</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) exportProposalPdf(selectedProposal, profile);
                }}
              >
                <Text style={styles.optionText}>Exportar PDF</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) {
                    Share.share({
                      message: buildProposalShareMessage(selectedProposal, profile),
                    });
                  }
                }}
              >
                <Text style={styles.optionText}>Compartilhar link</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) handleArchive(selectedProposal.id);
                }}
              >
                <Text style={styles.optionText}>Arquivar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.optionRow}
                onPress={() => {
                  setOptionsModalVisible(false);
                  if (selectedProposal) setDeleteConfirmId(selectedProposal.id);
                }}
              >
                <Text style={[styles.optionText, { color: C.redText }]}>Excluir</Text>
              </TouchableOpacity>

              <View style={{ height: 1, backgroundColor: C.borderDark, marginVertical: 8 }} />

              <TouchableOpacity style={styles.optionRow} onPress={() => setOptionsModalVisible(false)}>
                <Text style={[styles.optionText, { color: C.subtle, textAlign: 'center', width: '100%' }]}>
                  Cancelar
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* MODAL CONFIRMAÇÃO DE EXCLUSÃO */}
        <Modal
          visible={!!deleteConfirmId}
          animationType="fade"
          transparent
          onRequestClose={() => setDeleteConfirmId(null)}
        >
          <View style={styles.confirmOverlay}>
            <View style={styles.confirmCard}>
              <Text style={styles.confirmTitle}>Excluir proposta?</Text>
              <Text style={styles.confirmSub}>
                Tem certeza que deseja excluir esta proposta? Esta ação não pode ser desfeita.
              </Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
                <TouchableOpacity
                  style={styles.confirmCancelBtn}
                  onPress={() => setDeleteConfirmId(null)}
                >
                  <Text style={styles.confirmCancelTxt}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.confirmDeleteBtn} onPress={confirmDelete}>
                  <Text style={styles.confirmDeleteTxt}>Excluir</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </GestureHandlerRootView>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  wideItem: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.5,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  btnNew: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
  },
  btnNewText: { color: C.white, fontSize: 13, fontWeight: '700' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, color: '#fff', fontSize: 13, paddingVertical: 0 },
  statusChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  statusChipActive: { backgroundColor: C.white, borderColor: C.white },
  statusChipTxt: { fontSize: 11, fontWeight: '600', color: 'rgba(255,255,255,0.88)' },
  statusChipTxtActive: { color: C.navy, fontWeight: '800' },
  filterBar: {
    flexDirection: 'row',
    marginTop: 12,
    backgroundColor: 'rgba(0,0,0,0.18)',
    borderRadius: 12,
    padding: 3,
  },
  filterBtn: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
  filterBtnActive: { backgroundColor: C.white },
  filterBtnTxt: { fontSize: 13, fontWeight: '600', color: 'rgba(255,255,255,0.72)' },
  filterBtnTxtActive: { color: C.navy, fontWeight: '800' },
  clientGroupHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 10, paddingHorizontal: 4 },
  clientGroupAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.blueBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clientGroupAvatarTxt: { fontSize: 13, fontWeight: '800', color: C.blue },
  clientGroupName: { flex: 1, fontSize: 15, fontWeight: '800', color: C.ink },
  clientGroupBadge: { backgroundColor: C.blueBg, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  clientGroupBadgeTxt: { fontSize: 11, fontWeight: '800', color: C.blue },
  body: { flex: 1 },
  bodyContent: { padding: 16, paddingTop: 18, paddingBottom: 40 },
  emptyBodyContent: { flexGrow: 1, padding: 20, justifyContent: 'center' },
  emptyFilterBox: { paddingVertical: 40, alignItems: 'center' },
  emptyFilterTxt: { color: C.muted, fontSize: 14 },
  emptyStateContainer: { alignItems: 'center', paddingBottom: 24 },
  emptyIconCard: {
    width: 68,
    height: 68,
    borderRadius: 20,
    backgroundColor: C.blueBg,
    borderWidth: 1,
    borderColor: C.blueBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  emptyStateTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: C.ink,
    marginBottom: 8,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  emptyStateSub: {
    fontSize: 14,
    color: C.muted,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 24,
    paddingHorizontal: 16,
  },
  howItWorksCard: {
    width: '100%',
    backgroundColor: C.white,
    borderRadius: 20,
    padding: 20,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    ...SHADOWS.card,
  },
  howItWorksTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    marginBottom: 16,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumTxt: { color: C.white, fontSize: 11, fontWeight: '800' },
  stepText: { fontSize: 13, color: C.slate, fontWeight: '600', flex: 1 },
  btnPrimaryLarge: {
    width: '100%',
    backgroundColor: C.blue,
    borderRadius: 16,
    paddingVertical: 17,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.primaryBtn,
  },
  btnPrimaryLargeText: { color: C.white, fontSize: 16, fontWeight: '700', marginLeft: 10 },
  freeAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 18,
    backgroundColor: C.blueBg,
    borderWidth: 1,
    borderColor: C.blueBorder,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 12,
    width: '100%',
  },
  freeAlertText: { fontSize: 12, color: C.blueText, fontWeight: '500' },
  swipeWrap: { marginBottom: 12, overflow: 'hidden', borderRadius: 18 },
  swipeBtn: {
    backgroundColor: C.blue,
    width: 65,
    height: '100%',
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 10,
  },
  proposalCard: {
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
    backgroundColor: C.white,
    overflow: 'hidden',
    position: 'relative',
    ...SHADOWS.card,
  },
  proposalCardActive: { borderWidth: 1.5, borderColor: C.blue },
  statusStripe: {
    position: 'absolute',
    left: 0,
    top: 12,
    bottom: 12,
    width: 3.5,
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    zIndex: 2,
  },
  proposalHead: { paddingVertical: 15, paddingHorizontal: 16, paddingLeft: 18 },
  proposalTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  proposalClient: { fontSize: 16, fontWeight: '700', color: C.ink, flex: 1, paddingRight: 10 },
  expandedContent: { marginTop: 4 },
  followupAlert: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  followupAlertText: { fontSize: 12, color: C.blue, fontWeight: '600', flex: 1 },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    backgroundColor: C.surface,
    padding: 10,
    borderRadius: 10,
    gap: 8,
  },
  detailChip: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  detailsText: { fontSize: 12, color: C.muted, fontWeight: '600' },
  itemsList: { marginBottom: 12, borderTopWidth: 1, borderTopColor: C.borderLight, paddingTop: 10 },
  itemsTitle: { fontSize: 10, fontWeight: '800', color: C.muted, marginBottom: 8, textTransform: 'uppercase' },
  itemLine: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  itemLineName: { fontSize: 13, color: C.ink, flex: 1, paddingRight: 8 },
  itemLinePrice: { fontSize: 13, fontWeight: '700', color: C.ink },
  followupBox: { backgroundColor: C.blueBg, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 14 },
  followupBoxTitle: { fontWeight: '700', color: C.blueText, fontSize: 11, marginBottom: 4, textTransform: 'uppercase' },
  followupBoxMsg: { color: C.blueLink, fontSize: 12, fontStyle: 'italic' },
  followupHint: { marginTop: 6, fontSize: 11, color: C.blueText, fontWeight: '700' },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  btnSmGreen: { flex: 2, backgroundColor: C.greenWa, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  btnSmGreenText: { color: C.white, fontSize: 13, fontWeight: '700' },
  btnSmOutline: {
    flex: 1,
    backgroundColor: C.blueBg,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnSmOutlineText: { color: C.blue, fontSize: 13, fontWeight: '700' },
  btnSmOptions: {
    width: 44,
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proposalBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  proposalMeta: { fontSize: 14, flex: 1, marginRight: 8 },
  totalValueGreenList: { color: C.greenValue, fontWeight: '700' },
  proposalStatusSub: { fontSize: 12, color: C.subtle },
  proposalFoot: {
    backgroundColor: C.surface,
    borderTopWidth: 1,
    borderTopColor: C.borderLight,
    paddingVertical: 10,
    paddingHorizontal: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footTextMain: { fontSize: 13, flex: 1 },
  totalLabel: { color: C.muted, fontWeight: '600' },
  totalValueGreen: { color: C.greenValue, fontWeight: '800', fontSize: 15 },
  footTextSub: { fontSize: 12, color: C.blue, fontWeight: '600' },
  metricsFooter: {
    backgroundColor: C.white,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: C.borderSubtle,
  },
  metricsFooterInner: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  metricFooterItem: { alignItems: 'center', flex: 1 },
  metricFooterVal: {
    fontSize: 18,
    fontWeight: '800',
    color: C.ink,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  metricFooterLbl: { fontSize: 11, color: C.muted, marginTop: 1, fontWeight: '500' },
  metricFooterDivider: { width: 1, backgroundColor: C.borderDark },
  bottomSheetOverlay: { flex: 1, backgroundColor: 'rgba(13,22,38,0.55)', justifyContent: 'flex-end' },
  bottomSheetContainer: { backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  bottomSheetWide: { maxWidth: 560, width: '100%', alignSelf: 'center' },
  optionRow: { paddingVertical: 14, paddingHorizontal: 12 },
  optionText: { fontSize: 16, fontWeight: '600', color: C.ink },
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
  confirmSub: { fontSize: 14, color: C.muted, lineHeight: 20 },
  confirmCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  confirmCancelTxt: { color: C.muted, fontWeight: '700' },
  confirmDeleteBtn: {
    flex: 1,
    backgroundColor: C.redText,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  confirmDeleteTxt: { color: '#fff', fontWeight: '700' },
});
