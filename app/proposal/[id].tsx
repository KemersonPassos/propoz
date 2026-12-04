import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { AppIcon } from '../../components/ui/Icons';
import PremiumHeader from '../../components/ui/PremiumHeader';
import ResponsiveContainer from '../../components/ui/ResponsiveContainer';
import StatusBadge from '../../components/ui/StatusBadge';
import { C, SHADOWS } from '../../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../../constants/typography';
import {
  buildProposalWhatsappMessage,
  buildShareUrl,
  copyText,
  exportProposalPdf,
  getValidityStatus,
  openWhatsApp,
  duplicateProposal,
  isFreeLimitError,
  showAlert,
  showFreeLimitAlert,
} from '../../lib/helpers';
import { formatQtyUnit, isKitItem, normalizeTechSpecs } from '../../lib/units';
import { KitBadge, KitComponentsList } from '../../components/proposal/KitInfo';
import PhotoGallery from '../../components/proposal/PhotoGallery';
import OptionCards from '../../components/proposal/OptionCards';
import { normalizeOptions, recommendedOption } from '../../lib/proposalOptions';
import { TechSpecsList } from '../../components/proposal/TechSpecs';
import { supabase } from '../../lib/supabase';

export default function ProposalDetails() {
  const { id } = useLocalSearchParams();
  const proposalId = Array.isArray(id) ? id[0] : id;

  const [proposal, setProposal] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [clientPhone, setClientPhone] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [copiedBanner, setCopiedBanner] = useState(false);

  useEffect(() => {
    async function fetchData() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const user = session?.user;
        if (!user) {
          router.replace('/');
          return;
        }

        const [propRes, profRes] = await Promise.all([
          supabase.from('proposals').select('*').eq('id', proposalId).eq('user_id', user.id).single(),
          supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        ]);

        if (propRes.error || !propRes.data) throw propRes.error || new Error('Não encontrada');
        setProposal(propRes.data);
        if (profRes.data) setProfile(profRes.data);

        if (propRes.data.client_id) {
          const { data: cl } = await supabase
            .from('clients')
            .select('phone')
            .eq('id', propRes.data.client_id)
            .maybeSingle();
          if (cl?.phone) setClientPhone(cl.phone);
        }
      } catch {
        showAlert('Erro', 'Não foi possível carregar os detalhes.');
        router.back();
      } finally {
        setLoading(false);
      }
    }
    if (proposalId) fetchData();
  }, [proposalId]);

  const sendWhatsApp = () => {
    if (!proposal) return;
    const message = buildProposalWhatsappMessage(proposal, profile);
    openWhatsApp(message, clientPhone);
  };

  const handleCopyLink = async () => {
    if (!proposal) return;
    const url = buildShareUrl(proposal);
    const ok = await copyText(url);
    if (ok) {
      setCopiedBanner(true);
      setTimeout(() => setCopiedBanner(false), 2500);
    } else {
      showAlert('Link da proposta', url);
    }
  };

  const handleUpdateStatus = async (status: 'fechada' | 'recusada') => {
    if (!proposal) return;
    setBusyAction(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;
      const { error } = await supabase
        .from('proposals')
        .update({ status })
        .eq('id', proposal.id)
        .eq('user_id', user.id);
      if (error) throw error;
      setProposal((prev: any) => ({ ...prev, status }));
    } catch {
      showAlert('Erro', 'Não foi possível atualizar o status.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDuplicate = async () => {
    if (!proposal) return;
    setBusyAction(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;
      const { data: newProp, error } = await duplicateProposal(proposal, user.id, 'id');
      if (error) throw error;
      if (newProp) router.replace(`/edit-proposal/${newProp.id}` as any);
    } catch (e: any) {
      if (isFreeLimitError(e)) {
        showFreeLimitAlert(() => router.push('/upgrade' as any));
        return;
      }
      showAlert('Erro', e?.message || 'Não foi possível duplicar.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportPdf = async () => {
    if (!proposal) return;
    setBusyAction(true);
    try {
      await exportProposalPdf(proposal, profile);
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Falha ao exportar PDF.');
    } finally {
      setBusyAction(false);
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={C.blue} />
      </View>
    );
  }

  if (!proposal) return null;

  const formatDate = (dateString: string) => {
    if (!dateString) return 'Data desconhecida';
    return new Date(dateString).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  };

  const isVisualizada = proposal?.status === 'visualizada';
  const validityInfo = getValidityStatus(proposal.created_at, proposal.validity);

  return (
    <View style={styles.container}>
      <PremiumHeader radius={28} maxWidth={780}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBox} activeOpacity={0.75}>
            <AppIcon name="chevron-left" size={20} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Detalhes da Proposta</Text>
          <View style={styles.headerActions}>
            <TouchableOpacity
              onPress={() => router.push(`/edit-proposal/${proposalId}` as any)}
              style={styles.iconBox}
              activeOpacity={0.75}
            >
              <AppIcon name="edit-2" size={16} color="#fff" />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.iconBox}
              onPress={() => router.push(`/view/${proposal.share_id || proposal.id}?preview=1` as any)}
              activeOpacity={0.75}
            >
              <AppIcon name="external-link" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.headerBottomRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.clientName} numberOfLines={1}>
              {proposal.client_name}
            </Text>
            <Text style={styles.createdDate}>
              Criada em {formatDate(proposal.created_at)} · {validityInfo.label}
            </Text>
          </View>
          <StatusBadge status={proposal.status} uppercase />
        </View>
      </PremiumHeader>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        showsVerticalScrollIndicator={false}
      >
        <ResponsiveContainer maxWidth={780}>
          {isVisualizada && (
            <View style={styles.viewedAlert}>
              <View style={styles.viewedAlertIcon}>
                <AppIcon name="eye" size={16} color={C.blue} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.viewedAlertTitle}>Aberta pelo cliente</Text>
                <Text style={styles.viewedAlertSub}>Hora de fazer o follow-up!</Text>
              </View>
            </View>
          )}

          {normalizeOptions(proposal.options).length > 0 && (
            <View style={styles.specsCard}>
              <OptionCards
                options={normalizeOptions(proposal.options)}
                selectedId={
                  proposal.chosen_option_id || recommendedOption(normalizeOptions(proposal.options))?.id || null
                }
                locked={proposal.status === 'fechada'}
              />
              {proposal.status !== 'fechada' && (
                <Text style={styles.optionsHint}>
                  O cliente escolhe a opção na página da proposta. Abaixo: a recomendada.
                </Text>
              )}
            </View>
          )}

          <Text style={styles.sectionLabel}>ITENS E VALORES</Text>
          <View style={styles.itemsCard}>
            {proposal.items && proposal.items.length > 0 ? (
              proposal.items.map((item: any, index: number) => {
                const lineTotal = (Number(item.price) || 0) * (Number(item.qty) || 1);
                const isDisc = Boolean(item.isDiscount || lineTotal < 0);
                return (
                  <View
                    key={index}
                    style={[
                      styles.itemRow,
                      isDisc && { backgroundColor: '#FEFCE8' },
                      index === proposal.items.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    <View style={{ flex: 1, paddingRight: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        {!isDisc && isKitItem(item) && <KitBadge />}
                        <Text
                          style={[styles.itemName, { flexShrink: 1 }, isDisc && { color: C.greenText }]}
                          numberOfLines={1}
                        >
                          {item.name}
                        </Text>
                      </View>
                      {!isDisc && (
                        <Text style={[styles.itemDesc, TABULAR_NUMS]}>
                          {formatQtyUnit(item.qty, item.unit)} × R$ {Number(item.price).toLocaleString('pt-BR')}
                        </Text>
                      )}
                      {!isDisc && isKitItem(item) && (
                        <KitComponentsList components={item.components} kitQty={item.qty} />
                      )}
                    </View>
                    <Text style={[styles.itemPrice, TABULAR_NUMS, isDisc && { color: C.greenText }]}>
                      {isDisc
                        ? `- R$ ${Math.abs(lineTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                        : `R$ ${lineTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                    </Text>
                  </View>
                );
              })
            ) : (
              <View style={{ padding: 16 }}>
                <Text style={{ color: C.muted, fontSize: 13 }}>Sem itens adicionados.</Text>
              </View>
            )}

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>INVESTIMENTO TOTAL</Text>
              <Text style={[styles.totalValue, TABULAR_NUMS]}>
                R$ {Number(proposal.total_value ?? proposal.value).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </Text>
            </View>
          </View>

          {normalizeTechSpecs(proposal.tech_specs).length > 0 && (
            <View style={styles.specsCard}>
              <TechSpecsList specs={proposal.tech_specs} />
            </View>
          )}

          <View style={{ marginTop: 18 }}>
            <PhotoGallery photos={proposal.photos} />
          </View>

          {(proposal.payment_method || proposal.execution_time || proposal.warranty || proposal.notes) && (
            <>
              <Text style={styles.sectionLabel}>CONDIÇÕES E OBSERVAÇÕES</Text>
              <View style={styles.conditionsCard}>
                <View style={styles.condRow}>
                  <Text style={styles.condLbl}>Pagamento</Text>
                  <Text style={styles.condVal}>{proposal.payment_method || 'PIX / À vista'}</Text>
                </View>
                <View style={styles.condRow}>
                  <Text style={styles.condLbl}>Prazo de execução</Text>
                  <Text style={styles.condVal}>{proposal.execution_time || 'Imediato'}</Text>
                </View>
                {proposal.warranty ? (
                  <View style={[styles.condRow, !proposal.notes && { borderBottomWidth: 0 }]}>
                    <Text style={styles.condLbl}>Garantia</Text>
                    <Text style={styles.condVal}>{proposal.warranty}</Text>
                  </View>
                ) : null}
                {proposal.notes ? (
                  <View style={[styles.condRow, { borderBottomWidth: 0, flexDirection: 'column', alignItems: 'flex-start' }]}>
                    <Text style={styles.condLbl}>Observações</Text>
                    <Text style={[styles.condVal, { marginTop: 4, fontWeight: '500', color: C.muted }]}>
                      {proposal.notes}
                    </Text>
                  </View>
                ) : null}
              </View>
            </>
          )}

          <View style={styles.statusButtonsRow}>
            <TouchableOpacity
              style={[styles.btnStatus, styles.btnWa, { flex: 2 }]}
              onPress={sendWhatsApp}
              activeOpacity={0.85}
            >
              <AppIcon name="message-circle" size={16} color={C.white} />
              <Text style={[styles.btnStatusText, { color: C.white }]}>Enviar no WhatsApp</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.btnStatus,
                { backgroundColor: C.white, borderColor: C.blueBorder, borderWidth: 1, flex: 1.2 },
              ]}
              onPress={() => router.push(`/edit-proposal/${proposalId}` as any)}
              activeOpacity={0.8}
            >
              <AppIcon name="edit-2" size={14} color={C.blue} />
              <Text style={[styles.btnStatusText, { color: C.blue }]}>Editar</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.statusButtonsRow}>
            <TouchableOpacity
              style={[styles.btnStatus, styles.btnPrimary]}
              onPress={handleExportPdf}
              disabled={busyAction}
              activeOpacity={0.85}
            >
              <AppIcon name="download" size={15} color={C.white} />
              <Text style={[styles.btnStatusText, { color: C.white }]}>Exportar PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnStatus, { backgroundColor: C.blueBg, borderColor: C.blueBorder, borderWidth: 1 }]}
              onPress={handleDuplicate}
              disabled={busyAction}
              activeOpacity={0.8}
            >
              <AppIcon name="copy" size={15} color={C.blue} />
              <Text style={[styles.btnStatusText, { color: C.blue }]}>Duplicar</Text>
            </TouchableOpacity>
          </View>

          {proposal.status !== 'fechada' && (
            <View style={styles.statusButtonsRow}>
              <TouchableOpacity
                style={[styles.btnStatus, { backgroundColor: C.greenBg, borderWidth: 1, borderColor: C.greenBdr }]}
                onPress={() => handleUpdateStatus('fechada')}
                disabled={busyAction}
              >
                <AppIcon name="check" size={15} color={C.greenText} />
                <Text style={[styles.btnStatusText, { color: C.greenText }]}>Marcar Aprovada</Text>
              </TouchableOpacity>
              {proposal.status !== 'recusada' && (
                <TouchableOpacity
                  style={[styles.btnStatus, { backgroundColor: C.redBg, borderWidth: 1, borderColor: C.redBorder }]}
                  onPress={() => handleUpdateStatus('recusada')}
                  disabled={busyAction}
                >
                  <AppIcon name="x" size={15} color={C.redText} />
                  <Text style={[styles.btnStatusText, { color: C.redText }]}>Recusada</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <TouchableOpacity style={styles.btnGhost} onPress={handleCopyLink} activeOpacity={0.8}>
            <AppIcon name={copiedBanner ? 'check' : 'link'} size={15} color={copiedBanner ? C.greenText : C.blue} />
            <Text style={[styles.btnGhostText, copiedBanner && { color: C.greenText }]}>
              {copiedBanner ? 'Link copiado!' : 'Copiar link público da proposta'}
            </Text>
          </TouchableOpacity>
        </ResponsiveContainer>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  optionsHint: { fontSize: 12, color: C.muted, marginTop: 8 },
  specsCard: {
    marginTop: 18,
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
  },
  container: { flex: 1, backgroundColor: C.canvas },
  headerTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 18 },
  iconBox: {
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
    fontSize: 17,
    fontWeight: '700',
    color: C.white,
    marginLeft: 12,
    flex: 1,
  },
  headerActions: { flexDirection: 'row', gap: 8 },
  headerBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clientName: {
    fontSize: 22,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.3,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  createdDate: { fontSize: 12, color: C.blueA65, marginTop: 4 },
  body: { flex: 1 },
  bodyContent: { padding: 16, paddingTop: 18, paddingBottom: 40 },
  viewedAlert: {
    backgroundColor: C.blueBg,
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  viewedAlertIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewedAlertTitle: { fontSize: 13, fontWeight: '800', color: C.blueText },
  viewedAlertSub: { fontSize: 12, color: C.blueLink, marginTop: 1 },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  itemsCard: {
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
    backgroundColor: C.white,
    overflow: 'hidden',
    marginBottom: 18,
    ...SHADOWS.card,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  itemName: { fontSize: 14, fontWeight: '700', color: C.ink },
  itemDesc: { fontSize: 12, color: C.muted, marginTop: 3 },
  itemPrice: { fontSize: 15, fontWeight: '700', color: C.ink },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    backgroundColor: C.navy,
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.68)',
    letterSpacing: 0.8,
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '800',
    color: C.white,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  conditionsCard: {
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
    backgroundColor: C.white,
    paddingHorizontal: 16,
    marginBottom: 18,
    ...SHADOWS.card,
  },
  condRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  condLbl: { fontSize: 12, color: C.muted, fontWeight: '600' },
  condVal: { fontSize: 13, color: C.ink, fontWeight: '700' },
  statusButtonsRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  btnStatus: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnWa: { backgroundColor: C.greenWa, ...SHADOWS.greenBtn },
  btnPrimary: { backgroundColor: C.blue, ...SHADOWS.primaryBtn },
  btnStatusText: { fontSize: 13, fontWeight: '700' },
  btnGhost: {
    width: '100%',
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 14,
    paddingVertical: 14,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  btnGhostText: { color: C.blue, fontSize: 14, fontWeight: '700' },
});
