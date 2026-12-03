import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import ReanimatedSwipeable, { SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { AppIcon } from '../components/ui/Icons';
import PremiumHeader from '../components/ui/PremiumHeader';
import ResponsiveContainer from '../components/ui/ResponsiveContainer';
import { ProposalListSkeleton } from '../components/ui/Skeleton';
import StatusBadge, { getStatusMeta } from '../components/ui/StatusBadge';
import { C, SHADOWS } from '../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../constants/typography';
import { showAlert } from '../lib/helpers';
import { supabase } from '../lib/supabase';

function statusIcon(status: string) {
  const meta = getStatusMeta(status);
  if (status === 'fechada') return <AppIcon name="check" size={16} color={meta.iconColor} />;
  if (status === 'visualizada') return <AppIcon name="eye" size={16} color={meta.iconColor} />;
  return <AppIcon name="send" size={15} color={meta.iconColor} />;
}

export default function ArchivedProposals() {
  const [proposals, setProposals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const swipeableRefs = useRef<Record<string, SwipeableMethods | null>>({});
  const openedRowIdRef = useRef<string | null>(null);
  const [activeSwipeId, setActiveSwipeId] = useState<string | null>(null);

  const closeSwipeables = () => {
    const openedId = openedRowIdRef.current;
    if (openedId && swipeableRefs.current[openedId]) {
      swipeableRefs.current[openedId]?.close();
    }
    openedRowIdRef.current = null;
    setActiveSwipeId(null);
  };

  async function fetchArchivedProposals() {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/');
        return;
      }

      const { data, error } = await supabase
        .from('proposals')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_archived', true)
        .neq('status', 'excluida')
        .order('created_at', { ascending: false });

      if (error) throw error;
      setProposals(data || []);
    } catch (e: any) {
      console.log('Error fetching archived proposals:', e.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    fetchArchivedProposals();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchArchivedProposals();
  };

  const handleUnarchive = async (id: string) => {
    setProposals((prev) => prev.filter((p) => p.id !== id));

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      fetchArchivedProposals();
      return;
    }

    const { error } = await supabase
      .from('proposals')
      .update({ is_archived: false })
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      showAlert('Erro', 'Não foi possível desarquivar a proposta.');
      fetchArchivedProposals();
    }
  };

  const confirmDelete = async () => {
    const id = deleteConfirmId;
    if (!id) return;
    setDeleteConfirmId(null);
    setProposals((prev) => prev.filter((p) => p.id !== id));

    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) {
      fetchArchivedProposals();
      return;
    }

    const { error } = await supabase
      .from('proposals')
      .update({ status: 'excluida' })
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) {
      showAlert('Erro', 'Não foi possível excluir a proposta.');
      fetchArchivedProposals();
    }
  };

  const renderRightActions = (item: any) => (
    <View style={s.swipeActionsContainer}>
      <TouchableOpacity style={s.swipeBtnUnarchive} onPress={() => handleUnarchive(item.id)} activeOpacity={0.8}>
        <AppIcon name="rotate-ccw" size={18} color="#fff" />
      </TouchableOpacity>
      <TouchableOpacity style={s.swipeBtnDelete} onPress={() => setDeleteConfirmId(item.id)} activeOpacity={0.8}>
        <AppIcon name="trash-2" size={18} color="#fff" />
      </TouchableOpacity>
    </View>
  );

  return (
    <TouchableWithoutFeedback onPress={closeSwipeables}>
      <GestureHandlerRootView style={s.container}>
        <PremiumHeader radius={28} maxWidth={780}>
          <View style={s.headerRow}>
            <TouchableOpacity style={s.backBtn} activeOpacity={0.75} onPress={() => router.back()}>
              <AppIcon name="chevron-left" size={20} color="#fff" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.headerTitle}>Propostas Arquivadas</Text>
              <Text style={s.headerSub}>Deslize para restaurar ou excluir definitivamente</Text>
            </View>
          </View>
        </PremiumHeader>

        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.blue} />}
          onScrollBeginDrag={closeSwipeables}
        >
          <ResponsiveContainer maxWidth={780}>
            {loading && !refreshing ? (
              <ProposalListSkeleton count={3} />
            ) : proposals.length === 0 ? (
              <View style={s.emptyWrap}>
                <View style={s.emptyIconBox}>
                  <AppIcon name="archive" size={22} color={C.blue} />
                </View>
                <Text style={s.emptyTitle}>Nenhuma proposta arquivada</Text>
                <Text style={s.emptyTxt}>Propostas que você arquivar aparecerão aqui.</Text>
              </View>
            ) : (
              proposals.map((item) => {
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
                      <View style={s.recentRow}>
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
                              <Text style={[TABULAR_NUMS, { color: C.ink, fontWeight: '700' }]}>
                                R$ {Number(item.total_value ?? item.value).toLocaleString('pt-BR')}
                              </Text>
                            </Text>
                          </View>
                          <StatusBadge status={item.status} />
                        </View>
                      </View>
                    </ReanimatedSwipeable>
                  </View>
                );
              })
            )}
          </ResponsiveContainer>
        </ScrollView>

        <Modal
          visible={!!deleteConfirmId}
          animationType="fade"
          transparent
          onRequestClose={() => setDeleteConfirmId(null)}
        >
          <View style={s.confirmOverlay}>
            <View style={s.confirmCard}>
              <Text style={s.confirmTitle}>Excluir proposta arquivada?</Text>
              <Text style={s.confirmSub}>Ela não poderá ser recuperada depois.</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
                <TouchableOpacity style={s.confirmCancelBtn} onPress={() => setDeleteConfirmId(null)}>
                  <Text style={s.confirmCancelTxt}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.confirmDeleteBtn} onPress={confirmDelete}>
                  <Text style={s.confirmDeleteTxt}>Excluir</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </GestureHandlerRootView>
    </TouchableWithoutFeedback>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backBtn: {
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
    fontSize: 20,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.3,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  headerSub: { fontSize: 12, color: C.blueA65, marginTop: 2 },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 40 },
  emptyWrap: {
    paddingVertical: 32,
    paddingHorizontal: 20,
    alignItems: 'center',
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.borderSubtle,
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
  emptyTxt: { color: C.muted, fontSize: 13 },
  swipeWrap: { marginBottom: 12, overflow: 'hidden', borderRadius: 18 },
  recentRow: {
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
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
  recentInner: { flexDirection: 'row', alignItems: 'center', padding: 15, paddingLeft: 18 },
  recentIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  recentInfo: { flex: 1, paddingRight: 8 },
  recentName: { fontSize: 15, fontWeight: '700', color: C.ink },
  recentMeta: { fontSize: 12, color: C.muted, marginTop: 3 },
  swipeActionsContainer: { flexDirection: 'row', marginLeft: 10 },
  swipeBtnUnarchive: {
    backgroundColor: C.blue,
    width: 65,
    height: '100%',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  swipeBtnDelete: {
    backgroundColor: C.redText,
    width: 65,
    height: '100%',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
