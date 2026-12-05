import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { AppIcon } from '../../components/ui/Icons';
import PremiumHeader from '../../components/ui/PremiumHeader';
import ResponsiveContainer from '../../components/ui/ResponsiveContainer';
import { C, SHADOWS } from '../../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../../constants/typography';
import { isProActive, showAlert } from '../../lib/helpers';
import { TechSpec, isKitItem, normalizeTechSpecs, normalizeUnit } from '../../lib/units';
import { KitBadge, KitComponentsList } from '../../components/proposal/KitInfo';
import PhotoPicker from '../../components/proposal/PhotoPicker';
import TechSpecs from '../../components/proposal/TechSpecs';
import OptionsBuilder from '../../components/proposal/OptionsBuilder';
import QtyInput from '../../components/proposal/QtyInput';
import {
  ProposalOption,
  isOptionsProError,
  normalizeOptions,
  optionsChanged,
  useProposalOptions,
} from '../../lib/proposalOptions';
import {
  PhotoDraft,
  ProposalPhoto,
  draftsFromPhotos,
  normalizePhotos,
  syncProposalPhotos,
} from '../../lib/proposalPhotos';
import { reportAppError } from '../../lib/logger';
import { supabase } from '../../lib/supabase';

export default function EditProposal() {
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  const { id } = useLocalSearchParams();
  const proposalId = Array.isArray(id) ? id[0] : id;

  const [clientName, setClientName] = useState('');
  const [clientId, setClientId] = useState<string | null>(null);
  const [clientPhone, setClientPhone] = useState('');
  const [services, setServices] = useState<any[]>([]);
  const [selectedItems, setSelectedItems] = useState<Record<string, any>>({});
  const proposalOptions = useProposalOptions(selectedItems, setSelectedItems);
  const loadOptions = proposalOptions.load;
  const [isPro, setIsPro] = useState(false);
  const [savedOptions, setSavedOptions] = useState<unknown>(null);
  const [chosenOptionId, setChosenOptionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Desconto
  const [discountInput, setDiscountInput] = useState('');
  const [discountMode, setDiscountMode] = useState<'BRL' | 'PCT'>('BRL');

  // Condições
  const [validade, setValidade] = useState('7 dias');
  const [pagamento, setPagamento] = useState('PIX / À vista');
  const [prazo, setPrazo] = useState('Imediato');
  const [garantia, setGarantia] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [photoDrafts, setPhotoDrafts] = useState<PhotoDraft[]>([]);
  const [previousPhotos, setPreviousPhotos] = useState<ProposalPhoto[]>([]);
  const [techSpecs, setTechSpecs] = useState<TechSpec[]>([]);

  // Item avulso & edição de preço
  const [customModalVisible, setCustomModalVisible] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const [customItemQty, setCustomItemQty] = useState('1');

  const [editingService, setEditingService] = useState<any>(null);
  const [editPrice, setEditPrice] = useState('');

  useEffect(() => {
    async function loadData() {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const user = session?.user;
        if (!user) {
          router.replace('/');
          return;
        }

        const [catRes, propRes, profRes] = await Promise.all([
          supabase
            .from('services')
            .select('*')
            .eq('user_id', user.id)
            .eq('is_active', true)
            .order('category', { ascending: true }),
          supabase
            .from('proposals')
            .select('*')
            .eq('id', proposalId)
            .eq('user_id', user.id)
            .single(),
          supabase.from('profiles').select('plan, plan_expires_at').eq('id', user.id).maybeSingle(),
        ]);
        setIsPro(isProActive(profRes.data));

        if (propRes.error || !propRes.data) throw propRes.error || new Error('Proposta não encontrada');

        const prop = propRes.data;
        setServices(catRes.data || []);
        setClientName(prop.client_name || '');
        setClientId(prop.client_id || null);
        setValidade(prop.validity || '7 dias');
        setPagamento(prop.payment_method || 'PIX / À vista');
        setPrazo(prop.execution_time || 'Imediato');
        setGarantia(prop.warranty || '');
        setObservacoes(prop.notes || '');
        setPreviousPhotos(normalizePhotos(prop.photos));
        setPhotoDrafts(draftsFromPhotos(prop.photos));
        setTechSpecs(normalizeTechSpecs(prop.tech_specs));

        if (prop.client_id) {
          const { data: cl } = await supabase
            .from('clients')
            .select('phone')
            .eq('id', prop.client_id)
            .maybeSingle();
          if (cl?.phone) setClientPhone(cl.phone);
        }

        if (Array.isArray(prop.items)) {
          const initialItems: Record<string, any> = {};
          prop.items.forEach((item: any, idx: number) => {
            if (item.id === '__discount__' || item.isDiscount || Number(item.price) < 0) {
              setDiscountMode('BRL');
              setDiscountInput(String(Math.abs(Number(item.price) * (Number(item.qty) || 1))));
              return;
            }
            const itemKey = String(item.id || `legacy_${idx}`);
            initialItems[itemKey] = {
              ...item,
              id: itemKey,
              price: Number(item.price) || 0,
              qty: Number(item.qty) || 1,
            };
          });
          setSelectedItems(initialItems);
          // Proposta com opções: abre na recomendada, com as abas carregadas.
          loadOptions(normalizeOptions(prop.options), prop.chosen_option_id);
          setSavedOptions(prop.options ?? null);
          setChosenOptionId(prop.chosen_option_id || null);
        }
      } catch (err) {
        reportAppError('editProposal.loadData', err, { proposalId });
        showAlert('Erro', 'Não foi possível carregar a proposta.');
        router.back();
      } finally {
        setLoading(false);
      }
    }
    if (proposalId) loadData();
  }, [proposalId, loadOptions]);

  const updateQuantity = (service: any, amount: number) => {
    setSelectedItems((prev) => {
      const existing = prev[service.id];
      const currentQty = existing?.qty || 0;
      const newQty = Math.max(0, currentQty + amount);
      if (newQty === 0) {
        const next = { ...prev };
        delete next[service.id];
        return next;
      }
      return {
        ...prev,
        [service.id]: {
          ...service,
          price: existing?.price ?? Number(service.price) ?? 0,
          qty: newQty,
        },
      };
    });
  };

  const setQuantity = (service: any, qty: number) => {
    setSelectedItems((prev) => {
      if (qty <= 0) {
        const next = { ...prev };
        delete next[service.id];
        return next;
      }
      const existing = prev[service.id];
      return {
        ...prev,
        [service.id]: { ...service, price: existing?.price ?? Number(service.price) ?? 0, qty },
      };
    });
  };

  const extraProposalItems = useMemo(() => {
    const catalogIds = new Set(services.map((s) => String(s.id)));
    return Object.values(selectedItems).filter((item: any) => !catalogIds.has(String(item.id)));
  }, [services, selectedItems]);

  const subtotal = useMemo(
    () =>
      Object.values(selectedItems).reduce(
        (acc: number, item: any) => acc + (Number(item.price) || 0) * (Number(item.qty) || 0),
        0
      ),
    [selectedItems]
  );

  const parsedDiscountRaw = parseFloat(discountInput.replace(',', '.')) || 0;
  const discountAmount = useMemo(() => {
    if (parsedDiscountRaw <= 0 || subtotal <= 0) return 0;
    const raw =
      discountMode === 'PCT'
        ? (subtotal * Math.min(100, parsedDiscountRaw)) / 100
        : parsedDiscountRaw;
    return Math.min(subtotal, Math.round(raw * 100) / 100);
  }, [parsedDiscountRaw, discountMode, subtotal]);

  const finalTotal = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);

  const handleAddCustomItem = () => {
    const cleanName = customItemName.trim();
    const parsedPrice = parseFloat(customItemPrice.replace(',', '.')) || 0;
    const parsedQty = Math.max(1, parseInt(customItemQty, 10) || 1);
    if (!cleanName || parsedPrice <= 0) {
      showAlert('Atenção', 'Informe o nome e um valor maior que zero.');
      return;
    }
    const newId = `custom_${Date.now()}`;
    setSelectedItems((prev) => ({
      ...prev,
      [newId]: {
        id: newId,
        name: cleanName,
        price: parsedPrice,
        qty: parsedQty,
        category: 'Avulso',
        isCustom: true,
      },
    }));
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty('1');
    setCustomModalVisible(false);
  };

  const applyEditedPrice = () => {
    if (!editingService) return;
    const parsed = parseFloat(editPrice.replace(',', '.')) || 0;
    const currentQty = selectedItems[editingService.id]?.qty || 1;
    setSelectedItems((prev) => ({
      ...prev,
      [editingService.id]: {
        ...editingService,
        price: parsed,
        qty: currentQty,
      },
    }));
    setEditingService(null);
  };

  async function handleUpdate() {
    const positiveItems = Object.values(selectedItems);
    if (!clientName.trim() || positiveItems.length === 0 || finalTotal <= 0) {
      showAlert('Atenção', 'Preencha o nome do cliente e selecione ao menos um item.');
      return;
    }

    // Com opções (Pro): items/value = opção recomendada.
    let optionsPayload: ProposalOption[] | null = null;
    let optionMain: ProposalOption | null = null;
    if (proposalOptions.enabled) {
      const built = proposalOptions.buildPayload(discountMode, parsedDiscountRaw);
      if ('error' in built) {
        showAlert('Opções', built.error);
        return;
      }
      optionsPayload = built.options;
      // Já aprovada: items/value seguem a opção que o cliente escolheu, não a recomendada.
      optionMain = built.options.find((o) => o.id === chosenOptionId) || built.main;
    }
    // Só manda `options` se mudou (Pro vencido ainda edita texto de proposta com opções).
    const sendOptions = optionsChanged(optionsPayload, savedOptions);

    setSaving(true);
    try {
      const itemsArray =
        discountAmount > 0
          ? [
              ...positiveItems,
              {
                id: '__discount__',
                name:
                  discountMode === 'PCT'
                    ? `Desconto (${parsedDiscountRaw}%)`
                    : 'Desconto comercial',
                price: -discountAmount,
                qty: 1,
                category: 'Desconto',
                isDiscount: true,
              },
            ]
          : positiveItems;

      const mainService: any = positiveItems.reduce((prev: any, curr: any) =>
        (Number(prev.price) || 0) * (Number(prev.qty) || 0) >=
        (Number(curr.price) || 0) * (Number(curr.qty) || 0)
          ? prev
          : curr
      );

      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error('Acesso negado');

      if (clientId && clientPhone.trim()) {
        await supabase
          .from('clients')
          .update({ phone: clientPhone.trim() })
          .eq('id', clientId)
          .eq('user_id', user.id);
      }

      const baseUpdate = {
        client_name: clientName.trim(),
        items: optionMain ? optionMain.items : itemsArray,
        value: optionMain ? optionMain.value : finalTotal,
        ...(sendOptions ? { options: optionsPayload } : {}),
        service_type: `${mainService.category || 'Serviço'} · ${positiveItems.length} ${
          positiveItems.length === 1 ? 'item' : 'itens'
        }`,
        payment_method: pagamento,
        execution_time: prazo,
        warranty: garantia,
        notes: observacoes,
        tech_specs: normalizeTechSpecs(techSpecs),
      };

      let { error } = await supabase
        .from('proposals')
        .update({ ...baseUpdate, validity: validade })
        .eq('id', proposalId)
        .eq('user_id', user.id);

      if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('validity'))) {
        const retry = await supabase
          .from('proposals')
          .update(baseUpdate)
          .eq('id', proposalId)
          .eq('user_id', user.id);
        error = retry.error;
      }

      if (error) throw error;

      try {
        const res = await syncProposalPhotos(user.id, String(proposalId), photoDrafts, previousPhotos);
        if (res.failed > 0) {
          showAlert('Fotos', `${res.failed} foto(s) não subiram. As demais alterações foram salvas.`);
        }
      } catch (photoErr) {
        reportAppError('editProposal.photos', photoErr, { proposalId });
        showAlert('Fotos', 'As alterações foram salvas, mas as fotos não foram atualizadas.');
      }

      showAlert('Sucesso', 'Orçamento atualizado!');
      router.replace(`/proposal/${proposalId}` as any);
    } catch (error: any) {
      if (isOptionsProError(error)) {
        showAlert('Plano Pro', 'Opções de pacote para o cliente escolher são do plano Pro.');
        router.push('/upgrade' as any);
        return;
      }
      reportAppError('editProposal.handleUpdate', error, { proposalId });
      showAlert('Erro', error.message || 'Não foi possível atualizar.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={C.blue} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <View style={styles.container}>
        <PremiumHeader radius={26} maxWidth={780} style={{ paddingBottom: 18 }}>
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
              <AppIcon name="chevron-left" size={20} color="#fff" />
            </TouchableOpacity>
            <View>
              <Text style={styles.title}>Editar Orçamento</Text>
              <Text style={styles.subtitle}>{clientName || 'Ajuste os itens e condições'}</Text>
            </View>
          </View>
        </PremiumHeader>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <ResponsiveContainer maxWidth={780}>
            <View style={styles.card}>
              <Text style={styles.label}>CLIENTE</Text>
              <TextInput
                style={styles.input}
                value={clientName}
                onChangeText={setClientName}
                placeholder="Nome do cliente"
                placeholderTextColor={C.subtle}
              />

              {clientId && (
                <>
                  <Text style={styles.label}>WHATSAPP DO CLIENTE</Text>
                  <TextInput
                    style={[styles.input, { marginBottom: 0 }]}
                    value={clientPhone}
                    onChangeText={setClientPhone}
                    placeholder="(51) 99999-9999"
                    keyboardType="phone-pad"
                    placeholderTextColor={C.subtle}
                  />
                </>
              )}
            </View>

            <View style={{ marginTop: 14 }}>
              <OptionsBuilder
                isPro={isPro}
                drafts={proposalOptions.drafts}
                active={proposalOptions.active}
                totals={proposalOptions.totals(discountMode, parsedDiscountRaw)}
                onEnable={() => {
                  if (Object.keys(selectedItems).length === 0) {
                    showAlert('Opções', 'Escolha primeiro os itens da opção base.');
                    return;
                  }
                  proposalOptions.enable();
                }}
                onDisable={proposalOptions.disable}
                onSwitch={proposalOptions.switchTo}
                onRename={proposalOptions.rename}
                onRecommend={proposalOptions.setRecommended}
                onRemove={proposalOptions.remove}
                onUpgrade={() => {
                  showAlert('Plano Pro', 'Oferecer opções de pacote para o cliente escolher é do plano Pro.');
                  router.push('/upgrade' as any);
                }}
              />
            </View>

            {extraProposalItems.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>ITENS AVULSOS / PERSONALIZADOS</Text>
                {extraProposalItems.map((item: any) => (
                  <View key={item.id} style={[styles.itemRow, { borderColor: C.blueBorder, backgroundColor: C.blueBg }]}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        {isKitItem(item) && <KitBadge />}
                        <Text style={[styles.itemName, { flexShrink: 1 }]}>{item.name}</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => {
                          setEditingService(item);
                          setEditPrice(String(item.price).replace('.', ','));
                        }}
                      >
                        <Text style={[styles.itemPrice, TABULAR_NUMS]}>
                          R$ {Number(item.price).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} (editar)
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.stepper}>
                      <TouchableOpacity style={styles.stepBtn} onPress={() => updateQuantity(item, -1)}>
                        <Text style={styles.stepTxt}>−</Text>
                      </TouchableOpacity>
                      <QtyInput qty={item.qty} unit={item.unit} onCommit={(n) => setQuantity(item, n)} style={styles.qty} />
                      <TouchableOpacity
                        style={[styles.stepBtn, { backgroundColor: C.blue, borderColor: C.blue }]}
                        onPress={() => updateQuantity(item, 1)}
                      >
                        <Text style={[styles.stepTxt, { color: '#fff' }]}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </>
            )}

            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionLabel, { marginBottom: 0, marginTop: 0 }]}>SEU CATÁLOGO</Text>
              <TouchableOpacity style={styles.customBtn} onPress={() => setCustomModalVisible(true)}>
                <Text style={styles.customBtnTxt}>+ Item avulso</Text>
              </TouchableOpacity>
            </View>

            {services.map((item) => {
              const qty = selectedItems[item.id]?.qty || 0;
              const displayPrice = selectedItems[item.id]?.price ?? item.price;
              return (
                <View key={item.id} style={[styles.itemRow, qty > 0 && { borderColor: C.blue, backgroundColor: C.blueBg }]}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                      {isKitItem(item) && <KitBadge />}
                      <Text style={[styles.itemName, { flexShrink: 1 }]}>{item.name}</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => {
                        setEditingService(item);
                        setEditPrice(String(displayPrice).replace('.', ','));
                      }}
                    >
                      <Text style={[styles.itemPrice, TABULAR_NUMS]}>
                        R$ {Number(displayPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        {` / ${normalizeUnit(item.unit)}`} (editar)
                      </Text>
                    </TouchableOpacity>
                    {isKitItem(item) && <KitComponentsList components={item.components} kitQty={qty || 1} />}
                  </View>
                  <View style={styles.stepper}>
                    <TouchableOpacity style={styles.stepBtn} onPress={() => updateQuantity(item, -1)}>
                      <Text style={styles.stepTxt}>−</Text>
                    </TouchableOpacity>
                    <QtyInput qty={qty} unit={item.unit} onCommit={(n) => setQuantity(item, n)} style={styles.qty} />
                    <TouchableOpacity
                      style={[styles.stepBtn, { backgroundColor: C.blue, borderColor: C.blue }]}
                      onPress={() => updateQuantity(item, 1)}
                    >
                      <Text style={[styles.stepTxt, { color: '#fff' }]}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}

            <TechSpecs
              categories={Object.values(selectedItems).map((it: any) => String(it.category || ''))}
              value={techSpecs}
              onChange={setTechSpecs}
            />

            <PhotoPicker value={photoDrafts} onChange={setPhotoDrafts} />

            <View style={[styles.card, { marginTop: 14 }]}>
              <Text style={styles.label}>DESCONTO OPCIONAL</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
                <TouchableOpacity
                  style={[styles.modeBtn, discountMode === 'BRL' && styles.modeBtnActive]}
                  onPress={() => setDiscountMode('BRL')}
                >
                  <Text style={[styles.modeBtnTxt, discountMode === 'BRL' && styles.modeBtnTxtActive]}>R$</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modeBtn, discountMode === 'PCT' && styles.modeBtnActive]}
                  onPress={() => setDiscountMode('PCT')}
                >
                  <Text style={[styles.modeBtnTxt, discountMode === 'PCT' && styles.modeBtnTxtActive]}>%</Text>
                </TouchableOpacity>
                <TextInput
                  style={[styles.input, { flex: 2, marginBottom: 0, padding: 10 }]}
                  value={discountInput}
                  onChangeText={setDiscountInput}
                  keyboardType="numeric"
                  placeholder={discountMode === 'BRL' ? 'Ex: 50,00' : 'Ex: 10'}
                  placeholderTextColor={C.subtle}
                />
              </View>

              <Text style={styles.label}>CONDIÇÕES COMERCIAIS</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.miniLabel}>Validade</Text>
                  <TextInput style={styles.input} value={validade} onChangeText={setValidade} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.miniLabel}>Pagamento</Text>
                  <TextInput style={styles.input} value={pagamento} onChangeText={setPagamento} />
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.miniLabel}>Prazo</Text>
                  <TextInput style={styles.input} value={prazo} onChangeText={setPrazo} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.miniLabel}>Garantia</Text>
                  <TextInput
                    style={styles.input}
                    value={garantia}
                    onChangeText={setGarantia}
                    placeholder="Opcional"
                    placeholderTextColor={C.subtle}
                  />
                </View>
              </View>

              <Text style={styles.miniLabel}>Observações</Text>
              <TextInput
                style={[styles.input, { minHeight: 70, marginBottom: 0 }]}
                value={observacoes}
                onChangeText={setObservacoes}
                multiline
                placeholder="Materiais inclusos, detalhes técnicos..."
                placeholderTextColor={C.subtle}
              />
            </View>

            <View style={styles.totalBox}>
              <Text style={styles.totalLabel}>TOTAL ATUALIZADO</Text>
              <Text style={[styles.totalValue, TABULAR_NUMS]}>
                R$ {finalTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
              </Text>
            </View>

            <TouchableOpacity style={styles.btnSave} onPress={handleUpdate} disabled={saving} activeOpacity={0.85}>
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnSaveText}>Salvar Alterações</Text>
              )}
            </TouchableOpacity>
          </ResponsiveContainer>
        </ScrollView>

        {/* MODAL EDITAR PREÇO NA PROPOSTA */}
        <Modal visible={!!editingService} animationType="fade" transparent onRequestClose={() => setEditingService(null)}>
          <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setEditingService(null)}>
            <TouchableOpacity activeOpacity={1} style={[styles.sheet, isWide && styles.sheetWide]}>
              <Text style={styles.sheetTitle}>Ajustar valor nesta proposta</Text>
              <Text style={styles.sheetSub}>{editingService?.name}</Text>
              <TextInput
                style={[styles.input, TABULAR_NUMS]}
                value={editPrice}
                onChangeText={setEditPrice}
                keyboardType="numeric"
                autoFocus
              />
              <TouchableOpacity style={styles.btnSave} onPress={applyEditedPrice}>
                <Text style={styles.btnSaveText}>Aplicar preço</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* MODAL ITEM AVULSO */}
        <Modal visible={customModalVisible} animationType="fade" transparent onRequestClose={() => setCustomModalVisible(false)}>
          <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setCustomModalVisible(false)}>
            <TouchableOpacity activeOpacity={1} style={[styles.sheet, isWide && styles.sheetWide]}>
              <Text style={styles.sheetTitle}>Adicionar item avulso</Text>
              <TextInput
                style={styles.input}
                placeholder="Nome do item"
                value={customItemName}
                onChangeText={setCustomItemName}
                placeholderTextColor={C.subtle}
              />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <TextInput
                  style={[styles.input, { flex: 2 }]}
                  placeholder="Preço (R$)"
                  value={customItemPrice}
                  onChangeText={setCustomItemPrice}
                  keyboardType="numeric"
                  placeholderTextColor={C.subtle}
                />
                <TextInput
                  style={[styles.input, { flex: 1, textAlign: 'center' }]}
                  placeholder="Qtd"
                  value={customItemQty}
                  onChangeText={setCustomItemQty}
                  keyboardType="numeric"
                  placeholderTextColor={C.subtle}
                />
              </View>
              <TouchableOpacity style={styles.btnSave} onPress={handleAddCustomItem}>
                <Text style={styles.btnSaveText}>Adicionar</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: C.canvas },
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
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.3,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  subtitle: { fontSize: 12, color: C.blueA65, marginTop: 1 },
  body: { padding: 16, paddingBottom: 40 },
  card: {
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    marginBottom: 14,
    ...SHADOWS.card,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    marginBottom: 8,
    marginTop: 6,
    letterSpacing: 0.8,
  },
  customBtn: {
    backgroundColor: C.blueBg,
    borderWidth: 1,
    borderColor: C.blueBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  customBtnTxt: { fontSize: 12, fontWeight: '700', color: C.blue },
  label: { fontSize: 11, fontWeight: '800', color: C.muted, marginBottom: 8, letterSpacing: 0.6 },
  miniLabel: { fontSize: 10, fontWeight: '800', color: C.muted, marginBottom: 4, textTransform: 'uppercase' },
  input: {
    borderWidth: 1.5,
    borderColor: C.borderDark,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    backgroundColor: C.surface,
    color: C.ink,
    fontSize: 14,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 14,
    backgroundColor: C.white,
    borderRadius: 16,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    ...SHADOWS.cardSubtle,
  },
  itemName: { fontSize: 14, fontWeight: '700', color: C.ink },
  itemPrice: { fontSize: 12, color: C.blue, marginTop: 2, fontWeight: '600' },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.surface,
    padding: 3,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: C.borderSubtle,
  },
  stepBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: C.blueBorder,
    backgroundColor: C.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepTxt: { fontSize: 16, fontWeight: '700', color: C.blue },
  qty: { fontSize: 15, fontWeight: '800', minWidth: 20, textAlign: 'center', color: C.ink },
  modeBtn: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.borderDark,
    backgroundColor: C.surface,
  },
  modeBtnActive: { backgroundColor: C.blueBg, borderColor: C.blue },
  modeBtnTxt: { fontWeight: '700', color: C.muted },
  modeBtnTxtActive: { color: C.blue },
  totalBox: {
    backgroundColor: C.navy,
    padding: 18,
    borderRadius: 18,
    marginTop: 6,
    marginBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    ...SHADOWS.navyCard,
  },
  totalLabel: { fontSize: 10, fontWeight: '800', color: 'rgba(255,255,255,0.68)', letterSpacing: 0.8 },
  totalValue: {
    fontSize: 24,
    fontWeight: '800',
    color: C.white,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  btnSave: {
    backgroundColor: C.blue,
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
    ...SHADOWS.primaryBtn,
  },
  btnSaveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  overlay: { flex: 1, backgroundColor: 'rgba(13,22,38,0.55)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24 },
  sheetWide: { maxWidth: 540, width: '100%', alignSelf: 'center' },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: C.ink, marginBottom: 4 },
  sheetSub: { fontSize: 13, color: C.muted, marginBottom: 14 },
});
