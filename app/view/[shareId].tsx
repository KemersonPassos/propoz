import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ConfettiCannon from 'react-native-confetti-cannon';
import Svg, { Path, Polygon, Rect } from 'react-native-svg';
import { AppIcon } from '../../components/ui/Icons';
import PremiumHeader from '../../components/ui/PremiumHeader';
import ResponsiveContainer from '../../components/ui/ResponsiveContainer';
import { C, SHADOWS } from '../../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../../constants/typography';
import {
  exportProposalPdf,
  getCompanyDisplayName,
  getValidityStatus,
  openWhatsApp,
  showAlert,
  UUID_REGEX,
} from '../../lib/helpers';
import { formatQtyUnit, isKitItem, normalizeTechSpecs } from '../../lib/units';
import { KitComponentsList } from '../../components/proposal/KitInfo';
import PhotoGallery from '../../components/proposal/PhotoGallery';
import OptionCards from '../../components/proposal/OptionCards';
import { normalizeOptions, recommendedOption } from '../../lib/proposalOptions';
import { TechSpecsList } from '../../components/proposal/TechSpecs';
import { normalizePhotos } from '../../lib/proposalPhotos';
import { reportAppError } from '../../lib/logger';
import { supabase } from '../../lib/supabase';

const IconWpp = ({ width = 20, height = 20, fill = '#fff' }) => (
  <Svg width={width} height={height} viewBox="0 0 24 24" fill={fill}>
    <Path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133-.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347" />
  </Svg>
);

const NodePropozLogo = () => (
  <Svg width={12} height={12} viewBox="0 0 56 56" fill="none">
    <Rect x={13} y={10} width={26} height={32} rx={5} fill="rgba(255,255,255,.3)" />
    <Rect x={20} y={6} width={28} height={38} rx={5} fill="rgba(255,255,255,.85)" />
    <Polygon points="37,3 25,27 34,27 22,53 45,22 36,22" fill="white" />
  </Svg>
);

const NodeDefaultLogo = () => (
  <View style={s.empresaLogoFallback}>
    <Svg width={30} height={30} viewBox="0 0 56 56" fill="none">
      <Rect x={7} y={14} width={26} height={32} rx={5} fill="rgba(255,255,255,.2)" />
      <Rect x={13} y={10} width={26} height={32} rx={5} fill="rgba(255,255,255,.3)" />
      <Rect x={20} y={6} width={28} height={38} rx={5} fill="rgba(255,255,255,.95)" />
      <Polygon points="37,3 25,27 34,27 22,53 45,22 36,22" fill={C.blue} />
    </Svg>
  </View>
);

export default function ViewProposal() {
  const { shareId, preview } = useLocalSearchParams<{ shareId: string; preview?: string }>();
  const [proposal, setProposal] = useState<any>(null);
  const [vendor, setVendor] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [showConfetti, setShowConfetti] = useState(false);
  const [approving, setApproving] = useState(false);
  const [confirmApproveModal, setConfirmApproveModal] = useState(false);
  const [isOwnerPreview, setIsOwnerPreview] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [chosenOptionId, setChosenOptionId] = useState<string | null>(null);

  useEffect(() => {
    if (shareId) {
      loadProposal();
    }
  }, [shareId, preview]);

  async function loadProposal() {
    try {
      setLoading(true);
      setFetchError(null);
      const rawId = Array.isArray(shareId) ? shareId[0] : shareId;
      const cleanId = String(rawId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');

      if (!cleanId) {
        throw new Error('Identificador de proposta inválido');
      }

      if (!UUID_REGEX.test(cleanId)) {
        throw new Error('Identificador de proposta inválido');
      }

      // RPC com escopo mínimo: devolve só esta proposta + dados públicos do prestador.
      const { data: publicData, error: propError } = await supabase.rpc('get_public_proposal', {
        p_ref: cleanId,
      });

      if (propError || !publicData?.proposal) {
        setFetchError(propError?.message || 'Proposta não encontrada');
        throw propError || new Error('Proposta não encontrada');
      }

      const pureProposal = { ...publicData.proposal };
      setVendor(publicData.vendor || {});

      const ownerViewing = preview === '1' || Boolean(publicData.is_owner);
      setIsOwnerPreview(ownerViewing);

      if (!ownerViewing && (pureProposal.status === 'aguardando' || pureProposal.status === 'enviada')) {
        const { data: newStatus, error: updateError } = await supabase.rpc('mark_proposal_viewed', {
          p_ref: cleanId,
        });

        if (!updateError && newStatus) {
          pureProposal.status = newStatus;
        }
      }

      const opts = normalizeOptions(pureProposal.options);
      setChosenOptionId(pureProposal.chosen_option_id || recommendedOption(opts)?.id || null);
      setProposal(pureProposal);
    } catch (error) {
      reportAppError('publicView.loadProposal', error, { shareId });
      console.log('Erro ao carregar proposta (view):', error);
    } finally {
      setLoading(false);
    }
  }

  const handleApprove = async () => {
    if (!proposal) return;
    try {
      setApproving(true);
      const opts = normalizeOptions(proposal.options);
      const chosen = opts.find((o) => o.id === chosenOptionId) || recommendedOption(opts);
      const { error } = await supabase.rpc('approve_public_proposal', {
        p_ref: proposal.share_id || proposal.id,
        ...(chosen ? { p_option_id: chosen.id } : {}),
      });

      if (error) throw error;

      setConfirmApproveModal(false);
      setProposal({
        ...proposal,
        status: 'fechada',
        ...(chosen ? { chosen_option_id: chosen.id, items: chosen.items, value: chosen.value } : {}),
      });
      setShowConfetti(true);
    } catch (err) {
      reportAppError('publicView.handleApprove', err, { proposalId: proposal?.id });
      showAlert('Erro', 'Não foi possível aprovar a proposta. Tente novamente mais tarde.');
    } finally {
      setApproving(false);
    }
  };

  const handleWhatsApp = () => {
    const phoneToUse = vendor?.phone || vendor?.whatsapp;

    if (!phoneToUse) {
      showAlert('WhatsApp indisponível', 'O consultor ainda não cadastrou um número de telefone.');
      return;
    }

    const firstName = vendor?.owner_name?.split(' ')[0] || '';
    const opts = normalizeOptions(proposal?.options);
    const chosen = opts.find((o) => o.id === (proposal?.chosen_option_id || chosenOptionId));
    const optionTxt = chosen
      ? ` Escolhi a opção *${chosen.label}* (R$ ${chosen.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}).`
      : '';
    const msg =
      proposal?.status === 'fechada'
        ? `Olá ${firstName}! Acabei de aprovar a proposta para *${proposal.client_name}*.${optionTxt} Podemos alinhar os próximos passos?`
        : `Olá ${firstName}, recebi a proposta para *${proposal.client_name}* e gostaria de falar com você.`;

    openWhatsApp(msg, phoneToUse);
  };

  const handleDownloadPdf = async () => {
    if (!proposal) return;
    try {
      setExportingPdf(true);
      await exportProposalPdf(proposal, vendor);
    } catch (e: any) {
      showAlert('Erro', e?.message || 'Não foi possível gerar o PDF.');
    } finally {
      setExportingPdf(false);
    }
  };

  if (loading) {
    return (
      <View style={[s.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={C.blue} />
      </View>
    );
  }

  if (!proposal) {
    return (
      <View style={[s.container, { justifyContent: 'center', alignItems: 'center', padding: 20 }]}>
        <Text style={{ fontSize: 18, fontWeight: '700', color: C.ink }}>Proposta não encontrada</Text>
        {fetchError ? <Text style={{ color: C.muted, marginTop: 10 }}>{fetchError}</Text> : null}
      </View>
    );
  }

  // Com opções: a página mostra os itens/valor da opção selecionada.
  const options = normalizeOptions(proposal.options);
  const isApproved = proposal.status === 'fechada';
  const selectedOption =
    options.find((o) => o.id === (isApproved ? proposal.chosen_option_id || chosenOptionId : chosenOptionId)) ||
    recommendedOption(options);
  const items = selectedOption
    ? selectedOption.items
    : Array.isArray(proposal.items)
      ? proposal.items
      : [];
  const createdAt = proposal.created_at
    ? new Date(proposal.created_at).toLocaleDateString('pt-BR')
    : '';
  const validityInfo = getValidityStatus(proposal.created_at, proposal.validity);
  const companyDisplayName = getCompanyDisplayName(vendor, 'Proposta Comercial');

  const hasExecution = proposal.execution_time && proposal.execution_time.trim() !== '';
  const hasWarranty = proposal.warranty && proposal.warranty.trim() !== '';
  const hasPayment = proposal.payment_method && proposal.payment_method.trim() !== '';
  const totalValue = selectedOption
    ? selectedOption.value
    : Number(proposal.total_value ?? proposal.value ?? 0);

  const discountTotal = items.reduce((acc: number, item: any) => {
    const lt = (Number(item.price) || 0) * (Number(item.qty) || 1);
    return item.isDiscount || lt < 0 ? acc + Math.abs(lt) : acc;
  }, 0);

  return (
    <SafeAreaView style={s.container}>
      <StatusBar barStyle="light-content" />

      {isOwnerPreview && (
        <View style={s.previewBanner}>
          <Text style={s.previewBannerText}>
            Modo pré-visualização · Sua abertura não conta como visualização do cliente
          </Text>
        </View>
      )}

      <ScrollView contentContainerStyle={s.scrollContent} showsVerticalScrollIndicator={false}>
        <PremiumHeader
          radius={30}
          maxWidth={640}
          includeStatusBar={false}
          style={{
            paddingTop: Platform.OS === 'ios' ? 24 : 30,
            paddingBottom: 42,
          }}
        >
          <View style={s.statusBadge}>
            <View style={s.statusDotRing}>
              <View
                style={[
                  s.statusDot,
                  proposal.status === 'fechada' && { backgroundColor: '#4ADE80' },
                  validityInfo.isExpired && proposal.status !== 'fechada' && { backgroundColor: '#FBBF24' },
                ]}
              />
            </View>
            <Text style={s.statusBadgeText}>
              {proposal.status === 'fechada'
                ? 'Proposta Aprovada'
                : validityInfo.isExpired
                  ? 'Validade Expirada'
                  : 'Proposta Válida'}
            </Text>
          </View>

          <View style={s.empresaRow}>
            <View style={s.empresaLogoWrapper}>
              {vendor?.logo_url ? (
                <Image source={{ uri: vendor.logo_url }} style={s.empresaLogoImg} />
              ) : (
                <NodeDefaultLogo />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.empresaNome}>{companyDisplayName}</Text>
              <View style={s.empresaLocal}>
                <AppIcon name="map-pin" size={12} color="rgba(255,255,255,0.68)" />
                <Text style={s.empresaLocalTxt}>{vendor?.city || 'Atendimento Profissional'}</Text>
              </View>
            </View>
          </View>

          <Text style={s.paraLabel}>PROPOSTA PARA</Text>
          <Text style={s.paraNome}>{proposal.client_name}</Text>

          <View style={s.validadeRow}>
            <View style={s.validadePill}>
              <AppIcon name="calendar" size={12} color="rgba(255,255,255,0.78)" />
              <Text style={[s.validadePillTxt, TABULAR_NUMS]}>{createdAt}</Text>
            </View>
            <View style={s.validadePill}>
              <AppIcon name="clock" size={12} color="rgba(255,255,255,0.78)" />
              <Text style={s.validadePillTxt}>{validityInfo.pillLabel}</Text>
            </View>
          </View>
        </PremiumHeader>

        {/* BODY COM LEVE SOBREPOSIÇÃO */}
        <View style={s.bodyPadding}>
          <ResponsiveContainer maxWidth={640}>
            {options.length > 0 && (
              <View style={[s.card, { padding: 18 }]}>
                <OptionCards
                  options={options}
                  selectedId={selectedOption?.id || null}
                  onSelect={isOwnerPreview ? undefined : setChosenOptionId}
                  locked={isApproved}
                />
              </View>
            )}

            <View style={s.card}>
              <Text style={s.secLabel}>
                SERVIÇOS E MATERIAIS{selectedOption ? ` · ${selectedOption.label.toUpperCase()}` : ''}
              </Text>

              {items.map((item: any, idx: number) => {
                const qty = Number(item.qty) || 1;
                const lineTotal = (Number(item.price) || 0) * qty;
                const isDisc = Boolean(item.isDiscount || lineTotal < 0);
                return (
                  <View
                    key={item.id || idx}
                    style={[
                      s.itemRow,
                      isDisc && { backgroundColor: '#FEFCE8' },
                      idx === items.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    <View style={s.itemLeft}>
                      <View
                        style={[
                          s.itemQty,
                          isDisc && { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' },
                        ]}
                      >
                        <Text style={[s.itemQtyTxt, TABULAR_NUMS, isDisc && { color: '#92400E' }]}>
                          {isDisc ? 'DESCONTO' : isKitItem(item) ? `KIT · ${formatQtyUnit(qty, item.unit)}` : formatQtyUnit(qty, item.unit)}
                        </Text>
                      </View>
                      <Text style={s.itemNome}>{item.name}</Text>
                      {!isDisc && isKitItem(item) && (
                        <KitComponentsList components={item.components} kitQty={qty} initiallyOpen />
                      )}
                    </View>
                    <Text style={[s.itemValor, TABULAR_NUMS, isDisc && { color: C.greenValue, fontWeight: '700' }]}>
                      {isDisc
                        ? `- R$ ${Math.abs(lineTotal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                        : `R$ ${lineTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                    </Text>
                  </View>
                );
              })}

              {/* CARD EXECUTIVO NAVY */}
              <View style={s.totalRow}>
                <View>
                  <Text style={s.totalLabel}>INVESTIMENTO TOTAL</Text>
                  {discountTotal > 0 && (
                    <Text style={[s.totalDiscountNote, TABULAR_NUMS]}>
                      Economia aplicada: R$ {discountTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </Text>
                  )}
                </View>
                <Text style={[s.totalValor, TABULAR_NUMS]}>
                  R$ {totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </Text>
              </View>
            </View>

            {normalizeTechSpecs(proposal.tech_specs).length > 0 && (
              <View style={[s.card, { padding: 18 }]}>
                <TechSpecsList specs={proposal.tech_specs} />
              </View>
            )}

            {normalizePhotos(proposal.photos).length > 0 && (
              <View style={[s.card, { padding: 18 }]}>
                <PhotoGallery photos={proposal.photos} />
              </View>
            )}

            {proposal.notes && proposal.notes.trim() !== '' && (
              <View style={s.card}>
                <View style={s.obsBox}>
                  <View style={s.obsIconOut}>
                    <AppIcon name="alert-circle" size={15} color="#D97706" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.obsLabel}>OBSERVAÇÕES</Text>
                    <Text style={s.obsText}>{proposal.notes}</Text>
                  </View>
                </View>
              </View>
            )}

            {(hasExecution || hasWarranty || hasPayment) && (
              <View style={s.card}>
                <Text style={s.secLabel}>CONDIÇÕES COMERCIAIS</Text>
                <View style={s.condGrid}>
                  {hasExecution && (
                    <View style={s.condItemHalf}>
                      <View style={s.condHeadRow}>
                        <AppIcon name="clock" size={12} color={C.blue} />
                        <Text style={s.condLabel}>EXECUÇÃO</Text>
                      </View>
                      <Text style={s.condVal}>{proposal.execution_time}</Text>
                    </View>
                  )}
                  {hasWarranty && (
                    <View style={s.condItemHalf}>
                      <View style={s.condHeadRow}>
                        <AppIcon name="shield" size={12} color={C.green} />
                        <Text style={s.condLabel}>GARANTIA</Text>
                      </View>
                      <Text style={s.condVal}>{proposal.warranty}</Text>
                    </View>
                  )}
                  {hasPayment && (
                    <View style={s.condItemLine}>
                      <View style={s.condHeadRow}>
                        <AppIcon name="credit-card" size={12} color={C.blue} />
                        <Text style={s.condLabel}>PAGAMENTO</Text>
                      </View>
                      <Text style={s.condVal}>{proposal.payment_method}</Text>
                    </View>
                  )}
                </View>
              </View>
            )}

            {proposal.status === 'fechada' ? (
              <View style={[s.assinaturaCard, { backgroundColor: C.greenBg, borderColor: C.greenBorder }]}>
                <View style={[s.assIcon, { backgroundColor: '#DCFCE7', borderColor: C.greenBdr }]}>
                  <AppIcon name="check" size={20} color={C.greenValue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[s.assTitle, { color: C.greenText }]}>Proposta aprovada!</Text>
                  <Text style={[s.assSub, { color: C.greenValue }]}>
                    Obrigado pela confiança. Fale no WhatsApp abaixo para agendar a execução.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={s.assinaturaCard}>
                <View style={s.assIcon}>
                  <AppIcon name="check-circle" size={20} color={C.blue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.assTitle}>Pronto para fechar?</Text>
                  <Text style={s.assSub}>
                    Toque em “Aprovar Proposta” abaixo para confirmar o aceite deste orçamento.
                  </Text>
                </View>
              </View>
            )}

            <TouchableOpacity
              style={s.pdfDownloadBtn}
              activeOpacity={0.8}
              onPress={handleDownloadPdf}
              disabled={exportingPdf}
            >
              <AppIcon name="download" size={15} color={C.blue} />
              <Text style={s.pdfDownloadTxt}>
                {exportingPdf ? 'Preparando PDF...' : 'Baixar / Imprimir PDF'}
              </Text>
            </TouchableOpacity>

            <View style={s.propozFooter}>
              <View style={s.propozFooterIcon}>
                <NodePropozLogo />
              </View>
              <Text style={s.propozFooterText}>
                Proposta criada com <Text style={s.propozFooterTextBold}>propoz</Text>
              </Text>
            </View>
          </ResponsiveContainer>
        </View>
      </ScrollView>

      {/* FOOTER FIXO */}
      <View style={s.stickyFooter}>
        <ResponsiveContainer maxWidth={640} style={{ gap: 10 }}>
          {proposal.status !== 'fechada' && (
            <TouchableOpacity
              style={s.btnAprovar}
              activeOpacity={0.85}
              onPress={() => setConfirmApproveModal(true)}
              disabled={approving}
            >
              {approving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <AppIcon name="check" size={18} color="#fff" />
                  <Text style={s.btnAprovarTxt}>Aprovar Proposta</Text>
                </>
              )}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={s.btnWppOutline}
            activeOpacity={0.8}
            onPress={handleWhatsApp}
          >
            <IconWpp fill={C.ink} width={18} height={18} />
            <Text style={s.btnWppOutlineTxt}>
              {proposal.status === 'fechada' ? 'Avisar consultor no WhatsApp' : 'Falar no WhatsApp'}
            </Text>
          </TouchableOpacity>
        </ResponsiveContainer>
      </View>

      {/* MODAL CONFIRMAÇÃO DE ACEITE */}
      <Modal
        visible={confirmApproveModal}
        animationType="fade"
        transparent
        onRequestClose={() => setConfirmApproveModal(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>Confirmar aprovação</Text>
            <Text style={s.modalSub}>
              Você confirma o aceite da proposta de <Text style={{ fontWeight: '700' }}>{companyDisplayName}</Text> no valor de{' '}
              <Text style={[{ fontWeight: '800', color: C.greenValue }, TABULAR_NUMS]}>
                R$ {totalValue.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </Text>
              {selectedOption ? (
                <Text>
                  {' '}(opção <Text style={{ fontWeight: '700' }}>{selectedOption.label}</Text>)
                </Text>
              ) : null}
              ?
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}>
              <TouchableOpacity
                style={s.modalCancelBtn}
                onPress={() => setConfirmApproveModal(false)}
                disabled={approving}
              >
                <Text style={s.modalCancelTxt}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.modalConfirmBtn}
                onPress={handleApprove}
                disabled={approving}
              >
                {approving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={s.modalConfirmTxt}>Confirmar Aceite</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {showConfetti && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 9999, elevation: 9999 }]} pointerEvents="none">
          <ConfettiCannon
            count={200}
            origin={{ x: Dimensions.get('window').width / 2, y: Dimensions.get('window').height }}
            autoStart={true}
            fadeOut={true}
            fallSpeed={3500}
            explosionSpeed={500}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  previewBanner: {
    backgroundColor: C.navy,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.1)',
  },
  previewBannerText: { color: '#F8FAFC', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  scrollContent: { paddingBottom: 170 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 12,
    alignSelf: 'flex-start',
    marginBottom: 18,
  },
  statusDotRing: { width: 7, height: 7, borderRadius: 4 },
  statusDot: { width: '100%', height: '100%', borderRadius: 4, backgroundColor: '#4ADE80' },
  statusBadgeText: { fontSize: 12, fontWeight: '700', color: '#fff' },
  empresaRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 18 },
  empresaLogoWrapper: {
    width: 54,
    height: 54,
    borderRadius: 15,
    backgroundColor: C.glassFill,
    borderWidth: 1.5,
    borderColor: C.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  empresaLogoFallback: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  empresaLogoImg: { width: '100%', height: '100%', resizeMode: 'cover', borderRadius: 13 },
  empresaNome: {
    fontSize: 18,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.3,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  empresaLocal: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  empresaLocalTxt: { fontSize: 13, color: C.blueA65 },
  paraLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.62)',
    textTransform: 'uppercase',
    letterSpacing: 0.9,
    marginBottom: 4,
  },
  paraNome: {
    fontSize: 27,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.5,
    lineHeight: 32,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  validadeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, flexWrap: 'wrap' },
  validadePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  validadePillTxt: { fontSize: 12, color: 'rgba(255,255,255,0.9)', fontWeight: '500' },
  bodyPadding: { paddingHorizontal: 16, marginTop: -22, zIndex: 4 },
  card: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    overflow: 'hidden',
    marginBottom: 14,
    ...SHADOWS.card,
  },
  secLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingTop: 15,
    paddingHorizontal: 18,
    paddingBottom: 11,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  itemLeft: { flex: 1, paddingRight: 12 },
  itemQty: {
    alignSelf: 'flex-start',
    backgroundColor: C.canvas,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 6,
    paddingVertical: 2,
    paddingHorizontal: 7,
    marginBottom: 5,
  },
  itemQtyTxt: { color: C.blue, fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  itemNome: { fontSize: 15, fontWeight: '600', color: C.ink, lineHeight: 20 },
  itemValor: {
    fontSize: 15,
    fontWeight: '700',
    color: C.ink,
    marginTop: 2,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 18,
    paddingHorizontal: 18,
    backgroundColor: C.navy,
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.68)',
    letterSpacing: 0.9,
  },
  totalDiscountNote: {
    fontSize: 11,
    fontWeight: '600',
    color: '#86EFAC',
    marginTop: 3,
  },
  totalValor: {
    fontSize: 25,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.5,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  obsBox: { paddingVertical: 15, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'flex-start', gap: 11 },
  obsIconOut: {
    width: 30,
    height: 30,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  obsLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 3,
  },
  obsText: { fontSize: 13, color: '#78350F', lineHeight: 20, fontStyle: 'italic' },
  condGrid: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: C.borderLight, gap: 1 },
  condHeadRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  condItemLine: { width: '100%', backgroundColor: C.white, paddingVertical: 14, paddingHorizontal: 18 },
  condItemHalf: { width: '49.8%', backgroundColor: C.white, paddingVertical: 14, paddingHorizontal: 18, flexGrow: 1 },
  condLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  condVal: { fontSize: 15, fontWeight: '700', color: C.ink },
  assinaturaCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    padding: 18,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    ...SHADOWS.card,
  },
  assIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: C.blueBg,
    borderWidth: 1,
    borderColor: C.blueBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assTitle: { fontSize: 15, fontWeight: '800', color: C.ink },
  assSub: { fontSize: 12, color: C.muted, marginTop: 2, lineHeight: 17 },
  pdfDownloadBtn: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    ...SHADOWS.cardSubtle,
  },
  pdfDownloadTxt: { color: C.blue, fontSize: 13, fontWeight: '700' },
  propozFooter: { alignItems: 'center', paddingVertical: 14, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  propozFooterIcon: { width: 20, height: 20, borderRadius: 6, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center' },
  propozFooterText: { fontSize: 12, color: C.muted },
  propozFooterTextBold: { color: C.blue, fontWeight: '800' },
  stickyFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 32 : 16,
    borderTopWidth: 1,
    borderColor: C.borderSubtle,
    ...SHADOWS.floating,
  },
  btnAprovar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: C.green,
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 24,
    ...SHADOWS.greenBtn,
  },
  btnAprovarTxt: { fontSize: 16, fontWeight: '800', color: '#fff' },
  btnWppOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.borderDark,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  btnWppOutlineTxt: { fontSize: 14, fontWeight: '700', color: C.ink },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(13,22,38,0.6)', justifyContent: 'center', padding: 24 },
  modalCard: {
    backgroundColor: C.white,
    borderRadius: 24,
    padding: 24,
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    ...SHADOWS.card,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: C.ink,
    marginBottom: 8,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  modalSub: { fontSize: 14, color: C.slate, lineHeight: 21 },
  modalCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
  },
  modalCancelTxt: { color: C.slate, fontWeight: '700' },
  modalConfirmBtn: {
    flex: 1.4,
    backgroundColor: C.green,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    ...SHADOWS.greenBtn,
  },
  modalConfirmTxt: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
