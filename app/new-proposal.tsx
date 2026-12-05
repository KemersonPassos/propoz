import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppIcon } from '../components/ui/Icons';
import PremiumHeader from '../components/ui/PremiumHeader';
import ResponsiveContainer from '../components/ui/ResponsiveContainer';
import { ProposalListSkeleton } from '../components/ui/Skeleton';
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
  getCompanyDisplayName,
  isProActive,
  openWhatsApp,
  fetchMyProposalUsage,
  isFreeLimitError,
  showAlert,
  showFreeLimitAlert,
  startOfMonthSaoPaulo,
} from '../lib/helpers';
import { TechSpec, formatQtyUnit, isKitItem, normalizeTechSpecs, normalizeUnit } from '../lib/units';
import { KitBadge, KitComponentsList } from '../components/proposal/KitInfo';
import { reportAppError } from '../lib/logger';
import { supabase } from '../lib/supabase';
import { maybeAskPushPermission } from '../lib/pushNotifications';
import { PhotoDraft, syncProposalPhotos } from '../lib/proposalPhotos';
import PhotoPicker from '../components/proposal/PhotoPicker';
import TechSpecs from '../components/proposal/TechSpecs';
import OptionsBuilder from '../components/proposal/OptionsBuilder';
import { ProposalOption, isOptionsProError, useProposalOptions } from '../lib/proposalOptions';

const BrandLogoFallback = () => (
  <View style={s.logoContainer}>
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={3} stroke="#fff" strokeWidth={2} />
      <Path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="#fff" strokeWidth={2} strokeLinecap="round" />
    </Svg>
  </View>
);

// Quantidade digitável no contador (ex.: 20 m de cabo, 5 câmeras) sem precisar tocar no + várias vezes.
function QtyInput({
  qty,
  allowDecimal,
  onCommit,
}: {
  qty: number;
  allowDecimal: boolean;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(qty || 0).replace('.', ',');
  const commit = () => {
    if (draft === null) return;
    const parsed = parseFloat(draft.replace(',', '.'));
    let n = Number.isFinite(parsed) ? parsed : 0;
    n = allowDecimal ? Math.round(n * 100) / 100 : Math.round(n);
    setDraft(null);
    onCommit(Math.min(Math.max(0, n), 99999));
  };
  return (
    <TextInput
      value={shown}
      onFocus={() => setDraft(qty ? String(qty).replace('.', ',') : '')}
      onChangeText={(t) => setDraft(t.replace(allowDecimal ? /[^0-9,.]/g : /[^0-9]/g, ''))}
      onBlur={commit}
      onSubmitEditing={commit}
      keyboardType={allowDecimal ? 'decimal-pad' : 'number-pad'}
      returnKeyType="done"
      selectTextOnFocus
      maxLength={8}
      style={[s.qtyText, s.qtyInput, TABULAR_NUMS]}
    />
  );
}

export default function NewProposal() {
  const { width } = useWindowDimensions();
  const isWide = width >= 768;

  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [focusedField, setFocusedField] = useState<'name' | 'phone' | null>(null);
  const [services, setServices] = useState<any[]>([]);
  const [selectedItems, setSelectedItems] = useState<Record<string, any>>({});
  const proposalOptions = useProposalOptions(selectedItems, setSelectedItems);
  const [loading, setLoading] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [savedProposalData, setSavedProposalData] = useState<any>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [appConfig, setAppConfig] = useState<AppGlobalConfig>(DEFAULT_APP_CONFIG);

  // Clientes & Sugestões
  const [clients, setClients] = useState<any[]>([]);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);

  // Busca & Categorias
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('Todos');

  // Item avulso
  const [customModalVisible, setCustomModalVisible] = useState(false);
  const [customItemName, setCustomItemName] = useState('');
  const [customItemPrice, setCustomItemPrice] = useState('');
  const [customItemQty, setCustomItemQty] = useState('1');

  // Desconto opcional
  const [showDiscountBox, setShowDiscountBox] = useState(false);
  const [discountMode, setDiscountMode] = useState<'BRL' | 'PCT'>('BRL');
  const [discountInput, setDiscountInput] = useState('');

  // Condições comerciais retráteis
  const [showConditions, setShowConditions] = useState(false);
  const [validade, setValidade] = useState('7 dias');
  const [pagamento, setPagamento] = useState('PIX / À vista');
  const [prazo, setPrazo] = useState('Imediato');
  const [garantia, setGarantia] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [photoDrafts, setPhotoDrafts] = useState<PhotoDraft[]>([]);
  const [techSpecs, setTechSpecs] = useState<TechSpec[]>([]);

  // Edição de preço
  const [editingService, setEditingService] = useState<any>(null);
  const [editPrice, setEditPrice] = useState('');
  const [savingPrice, setSavingPrice] = useState(false);

  useEffect(() => {
    fetchData();
  }, []);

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

      const [profRes, clientsRes, servicesRes, cfg] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
        supabase.from('clients').select('*').eq('user_id', user.id).order('name', { ascending: true }),
        supabase
          .from('services')
          .select('*')
          .eq('user_id', user.id)
          .eq('is_active', true)
          .order('category', { ascending: true }),
        fetchAppConfig(),
      ]);

      setProfile(profRes.data ?? null);
      setAppConfig(cfg);
      if (clientsRes.data) setClients(clientsRes.data);
      if (servicesRes.error) throw servicesRes.error;
      setServices(servicesRes.data || []);
    } catch (err) {
      reportAppError('newProposal.fetchData', err);
      showAlert('Erro', 'Falha ao carregar dados iniciais.');
    } finally {
      setLoadingCatalog(false);
    }
  }

  const checkLimit = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (!user) return false;

    const [{ data: userProfile }, cfg] = await Promise.all([
      supabase
        .from('profiles')
        .select('plan, plan_expires_at, custom_monthly_limit')
        .eq('id', user.id)
        .maybeSingle(),
      fetchAppConfig(),
    ]);

    if (isProActive(userProfile)) return true;

    // Mesma fonte do bloqueio no banco; se a RPC falhar, conta as propostas do mês.
    const usage = await fetchMyProposalUsage();
    const effectiveLimit = usage?.limit || getEffectiveFreeLimit(userProfile, cfg);
    let used = usage?.used ?? null;

    if (used === null) {
      const { count, error } = await supabase
        .from('proposals')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .gte('created_at', startOfMonthSaoPaulo().toISOString());
      if (error) return true; // o banco bloqueia de qualquer jeito
      used = count ?? 0;
    }

    if (used >= effectiveLimit) {
      showFreeLimitAlert(() => router.push('/upgrade' as any), effectiveLimit);
      return false;
    }
    return true;
  };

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

  const buildItemsWithDiscount = () => {
    const baseItems = Object.values(selectedItems);
    if (discountAmount > 0) {
      return [
        ...baseItems,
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
      ];
    }
    return baseItems;
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    services.forEach((svc) => {
      if (svc.category) set.add(String(svc.category).trim());
    });
    return ['Todos', ...Array.from(set)];
  }, [services]);

  const customItemsSelected = useMemo(
    () => Object.values(selectedItems).filter((item: any) => item.isCustom),
    [selectedItems]
  );

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return services.filter((svc) => {
      const matchesCat =
        activeCategory === 'Todos' ||
        String(svc.category || '').trim().toLowerCase() === activeCategory.toLowerCase();
      const matchesQuery =
        !q ||
        String(svc.name || '').toLowerCase().includes(q) ||
        String(svc.category || '').toLowerCase().includes(q);
      return matchesCat && matchesQuery;
    });
  }, [services, searchQuery, activeCategory]);

  const handleAddCustomItem = () => {
    const cleanName = customItemName.trim();
    const parsedPrice = parseFloat(customItemPrice.replace(',', '.')) || 0;
    const parsedQty = Math.max(1, parseInt(customItemQty, 10) || 1);
    if (!cleanName || parsedPrice <= 0) {
      showAlert('Atenção', 'Informe o nome do item e um valor maior que zero.');
      return;
    }
    const id = `custom_${Date.now()}`;
    setSelectedItems((prev) => ({
      ...prev,
      [id]: {
        id,
        name: cleanName,
        price: parsedPrice,
        qty: parsedQty,
        category: 'Avulso',
        unit: 'un',
        isCustom: true,
      },
    }));
    setCustomItemName('');
    setCustomItemPrice('');
    setCustomItemQty('1');
    setCustomModalVisible(false);
  };

  const openPriceEdit = (service: any) => {
    const currentPrice = selectedItems[service.id]?.price ?? service.price;
    setEditingService(service);
    setEditPrice(String(currentPrice).replace('.', ','));
  };

  const applyPriceThisProposal = () => {
    if (!editingService) return;
    const parsed = parseFloat(editPrice.replace(',', '.')) || 0;
    const svc = editingService;
    const currentQty = selectedItems[svc.id]?.qty || 1;
    setSelectedItems((prev) => ({
      ...prev,
      [svc.id]: { ...svc, price: parsed, qty: currentQty },
    }));
    setEditingService(null);
  };

  const applyPriceAndSave = async () => {
    if (!editingService) return;
    const parsed = parseFloat(editPrice.replace(',', '.')) || 0;
    const svc = editingService;
    setSavingPrice(true);
    try {
      if (!svc.isCustom) {
        const { error } = await supabase.from('services').update({ price: parsed }).eq('id', svc.id);
        if (error) throw error;
        setServices((prev) => prev.map((item) => (item.id === svc.id ? { ...item, price: parsed } : item)));
      }
      const currentQty = selectedItems[svc.id]?.qty || 0;
      if (currentQty > 0) {
        setSelectedItems((prev) => ({
          ...prev,
          [svc.id]: { ...svc, price: parsed, qty: currentQty },
        }));
      }
    } catch {
      showAlert('Erro', 'Não foi possível salvar o preço no catálogo.');
    } finally {
      setSavingPrice(false);
      setEditingService(null);
    }
  };

  const handleSave = async (shouldShare: boolean) => {
    setLoading(true);
    const canSave = await checkLimit();
    if (!canSave) {
      setLoading(false);
      return;
    }

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) throw new Error('Usuário não autenticado');

      const positiveItems = Object.values(selectedItems);
      // Com opções (Pro): items/value = opção recomendada; todas vão em `options`.
      let itemsArray = buildItemsWithDiscount();
      let valueToSave = finalTotal;
      let optionsPayload: ProposalOption[] | null = null;
      if (proposalOptions.enabled) {
        const built = proposalOptions.buildPayload(discountMode, parsedDiscountRaw);
        if ('error' in built) {
          showAlert('Opções', built.error);
          return;
        }
        optionsPayload = built.options;
        itemsArray = built.main.items;
        valueToSave = built.main.value;
      }
      const mainService = positiveItems.reduce(
        (prev: any, curr: any) =>
          (Number(prev?.price) || 0) * (Number(prev?.qty) || 0) >=
          (Number(curr?.price) || 0) * (Number(curr?.qty) || 0)
            ? prev
            : curr,
        positiveItems[0]
      );
      const serviceTypeLabel = mainService
        ? `${mainService.category || 'Serviço'} · ${positiveItems.length} ${
            positiveItems.length === 1 ? 'item' : 'itens'
          }`
        : 'Serviço';

      let finalClientId = selectedClientId;
      const cleanName = clientName.trim();
      const cleanPhone = clientPhone.trim();

      if (finalClientId && cleanPhone) {
        const existingClient = clients.find((c) => c.id === finalClientId);
        if (existingClient && !existingClient.phone) {
          await supabase.from('clients').update({ phone: cleanPhone }).eq('id', finalClientId);
        }
      } else if (!finalClientId && cleanName) {
        const existing = clients.find((c) => c.name.toLowerCase() === cleanName.toLowerCase());
        if (existing) {
          finalClientId = existing.id;
          if (cleanPhone && !existing.phone) {
            await supabase.from('clients').update({ phone: cleanPhone }).eq('id', existing.id);
          }
        } else {
          const clientPayload: Record<string, any> = {
            user_id: user.id,
            name: cleanName,
          };
          if (cleanPhone) clientPayload.phone = cleanPhone;

          let { data: newClient, error: clientErr } = await supabase
            .from('clients')
            .insert([clientPayload])
            .select('id')
            .single();

          if (clientErr && cleanPhone) {
            const retry = await supabase
              .from('clients')
              .insert([{ user_id: user.id, name: cleanName }])
              .select('id')
              .single();
            newClient = retry.data;
          }

          if (newClient) {
            finalClientId = newClient.id;
            setClients((prev) => [
              ...prev,
              { id: newClient.id, name: cleanName, phone: cleanPhone, user_id: user.id },
            ]);
          }
        }
      }

      const basePayload = {
        client_name: cleanName,
        client_id: finalClientId,
        value: valueToSave,
        user_id: user.id,
        items: itemsArray,
        status: 'enviada',
        payment_method: pagamento,
        warranty: garantia,
        execution_time: prazo,
        notes: observacoes,
        ...(normalizeTechSpecs(techSpecs).length > 0 ? { tech_specs: normalizeTechSpecs(techSpecs) } : {}),
        ...(optionsPayload ? { options: optionsPayload } : {}),
      };

      let { data, error } = await supabase
        .from('proposals')
        .insert([
          {
            ...basePayload,
            service_type: serviceTypeLabel,
            validity: validade,
          },
        ])
        .select('id, share_id')
        .single();

      if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('validity'))) {
        const retry = await supabase
          .from('proposals')
          .insert([{ ...basePayload, service_type: serviceTypeLabel }])
          .select('id, share_id')
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) throw error;

      // Fotos sobem depois do insert: o caminho no storage precisa do id da proposta.
      let savedPhotos: any[] = [];
      if (data?.id && photoDrafts.length > 0) {
        try {
          const res = await syncProposalPhotos(user.id, data.id, photoDrafts);
          savedPhotos = res.photos;
          if (res.failed > 0) {
            showAlert('Fotos', `A proposta foi salva, mas ${res.failed} foto(s) não subiram. Tente de novo em Editar.`);
          }
        } catch (photoErr) {
          reportAppError('newProposal.photos', photoErr);
          showAlert('Fotos', 'A proposta foi salva, mas as fotos não subiram. Tente de novo em Editar.');
        }
      }

      setShowPreview(false);

      if (shouldShare) {
        setSavedProposalData({
          ...data,
          client_name: cleanName,
          client_phone: cleanPhone,
          value: valueToSave,
          validity: validade,
          items: itemsArray,
          options: optionsPayload,
          payment_method: pagamento,
          warranty: garantia,
          execution_time: prazo,
          notes: observacoes,
          photos: savedPhotos,
          tech_specs: normalizeTechSpecs(techSpecs),
        });

        setTimeout(() => {
          setShowSuccess(true);
        }, 350);
      } else {
        router.replace('/proposals');
      }
    } catch (e: any) {
      if (isFreeLimitError(e)) {
        showFreeLimitAlert(() => router.push('/upgrade' as any));
        return;
      }
      if (isOptionsProError(e)) {
        showAlert('Plano Pro', 'Opções de pacote para o cliente escolher são do plano Pro.');
        router.push('/upgrade' as any);
        return;
      }
      reportAppError('newProposal.handleSave', e);
      showAlert('Erro ao salvar', e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleExportPdf = async (proposalData: any) => {
    try {
      setPdfLoading(true);
      await exportProposalPdf(proposalData, profile);
    } catch (e: any) {
      showAlert('Erro', 'Falha ao gerar o PDF da proposta. ' + (e?.message || ''));
    } finally {
      setPdfLoading(false);
    }
  };

  const handleOpenPreview = async () => {
    if (!clientName.trim()) return showAlert('Ops', 'Informe o nome do cliente.');
    if (Object.keys(selectedItems).length === 0 || finalTotal <= 0) {
      return showAlert('Ops', 'Selecione ao menos um serviço ou item.');
    }

    setLoading(true);
    const canContinue = await checkLimit();
    setLoading(false);

    if (canContinue) {
      setShowPreview(true);
    }
  };

  const handleExportPDFPreview = async () => {
    const pseudoProposal = {
      client_name: clientName.trim(),
      validity: validade,
      items: buildItemsWithDiscount(),
      value: finalTotal,
      notes: observacoes,
      execution_time: prazo,
      warranty: garantia,
      payment_method: pagamento,
    };
    await handleExportPdf(pseudoProposal);
  };

  const companyName = getCompanyDisplayName(profile, 'Minha Empresa');
  const selectedCount = Object.keys(selectedItems).length;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <View style={s.container}>
        <PremiumHeader radius={26} maxWidth={780} style={{ paddingBottom: 18 }}>
          <View style={s.headerRow}>
            <TouchableOpacity onPress={() => router.back()} style={s.backBtnBox} activeOpacity={0.75}>
              <AppIcon name="chevron-left" size={20} color="#fff" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={s.headerTitle}>Nova proposta</Text>
              <Text style={s.headerSub}>
                {selectedCount === 0
                  ? 'Preencha o cliente e selecione os serviços'
                  : `${selectedCount} ${selectedCount === 1 ? 'item selecionado' : 'itens selecionados'}`}
              </Text>
            </View>
          </View>
        </PremiumHeader>

        <ScrollView
          style={s.body}
          contentContainerStyle={s.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <ResponsiveContainer maxWidth={780}>
            {/* CLIENTE + WHATSAPP */}
            <View style={s.clientCard}>
              <Text style={s.sectionLabel}>DADOS DO CLIENTE</Text>
              <View style={{ position: 'relative', zIndex: 20 }}>
                <TextInput
                  style={[s.input, focusedField === 'name' && s.inputFocused]}
                  placeholder="Nome do cliente — ex: Condomínio Solar"
                  value={clientName}
                  onChangeText={(text) => {
                    setClientName(text);
                    setSelectedClientId(null);
                    setShowClientSuggestions(text.length > 0);
                  }}
                  onFocus={() => {
                    setFocusedField('name');
                    if (clientName.length > 0) setShowClientSuggestions(true);
                  }}
                  onBlur={() => {
                    setFocusedField(null);
                    setTimeout(() => setShowClientSuggestions(false), 200);
                  }}
                  placeholderTextColor={C.subtle}
                />
                {showClientSuggestions &&
                  (() => {
                    const filtered = clients.filter((c) =>
                      c.name.toLowerCase().includes(clientName.toLowerCase())
                    );
                    const exactMatch = clients.some(
                      (c) => c.name.toLowerCase() === clientName.trim().toLowerCase()
                    );
                    if (filtered.length === 0 && !clientName.trim()) return null;
                    return (
                      <View style={s.suggestionsBox}>
                        {filtered.slice(0, 5).map((client) => (
                          <TouchableOpacity
                            key={client.id}
                            style={s.suggestionRow}
                            activeOpacity={0.75}
                            onPress={() => {
                              setClientName(client.name);
                              setClientPhone(client.phone || '');
                              setSelectedClientId(client.id);
                              setShowClientSuggestions(false);
                            }}
                          >
                            <View style={s.suggestionAvatar}>
                              <Text style={s.suggestionAvatarTxt}>
                                {client.name.charAt(0).toUpperCase()}
                              </Text>
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={s.suggestionName}>{client.name}</Text>
                              {client.phone ? <Text style={s.suggestionMeta}>{client.phone}</Text> : null}
                            </View>
                          </TouchableOpacity>
                        ))}
                        {!exactMatch && clientName.trim().length > 0 && (
                          <TouchableOpacity
                            style={s.suggestionNewRow}
                            activeOpacity={0.75}
                            onPress={() => setShowClientSuggestions(false)}
                          >
                            <Text style={s.suggestionNewTxt}>+ Novo cliente “{clientName.trim()}”</Text>
                            <Text style={s.suggestionNewSub}>Será cadastrado ao salvar a proposta</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })()}
              </View>

              <TextInput
                style={[s.input, { marginBottom: 0 }, focusedField === 'phone' && s.inputFocused]}
                placeholder="WhatsApp do cliente (opcional) — ex: (51) 99999-9999"
                value={clientPhone}
                onChangeText={setClientPhone}
                onFocus={() => setFocusedField('phone')}
                onBlur={() => setFocusedField(null)}
                keyboardType="phone-pad"
                placeholderTextColor={C.subtle}
              />
            </View>

            {/* BUSCA + CATEGORIAS + ITEM AVULSO */}
            <View style={s.sectionHeaderRow}>
              <Text style={[s.sectionLabel, { marginBottom: 0 }]}>SERVIÇOS E MATERIAIS</Text>
              <TouchableOpacity
                onPress={() => setCustomModalVisible(true)}
                style={s.customItemPill}
                activeOpacity={0.8}
              >
                <Text style={s.customItemPillTxt}>+ Item avulso</Text>
              </TouchableOpacity>
            </View>

            <View style={s.searchBox}>
              <AppIcon name="search" size={15} color={C.subtle} />
              <TextInput
                style={s.searchInput}
                placeholder="Buscar no catálogo..."
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholderTextColor={C.subtle}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Text style={{ color: C.blue, fontWeight: '700', fontSize: 12 }}>Limpar</Text>
                </TouchableOpacity>
              )}
            </View>

            {categories.length > 2 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 12 }}
                contentContainerStyle={{ gap: 8 }}
              >
                {categories.map((cat) => {
                  const active = activeCategory === cat;
                  return (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setActiveCategory(cat)}
                      style={[s.catChip, active && s.catChipActive]}
                      activeOpacity={0.8}
                    >
                      <Text style={[s.catChipTxt, active && s.catChipTxtActive]}>{cat}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}

            <OptionsBuilder
              isPro={isProActive(profile)}
              drafts={proposalOptions.drafts}
              active={proposalOptions.active}
              totals={proposalOptions.totals(discountMode, parsedDiscountRaw)}
              onEnable={() => {
                if (Object.keys(selectedItems).length === 0) {
                  showAlert('Opções', 'Escolha primeiro os itens da opção base; eles serão copiados para as 3 opções.');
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

            {/* ITENS AVULSOS ADICIONADOS */}
            {customItemsSelected.length > 0 && (
              <View style={[s.servicesCard, { marginBottom: 12, borderColor: C.blueBorder }]}>
                <View style={s.customHeaderBanner}>
                  <Text style={s.customHeaderBannerTxt}>ITENS AVULSOS NESTA PROPOSTA</Text>
                </View>
                {customItemsSelected.map((item: any, idx: number) => (
                  <View
                    key={item.id}
                    style={[
                      s.serviceRow,
                      s.serviceRowActive,
                      idx === customItemsSelected.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    <TouchableOpacity
                      style={s.serviceLeft}
                      onPress={() => updateQuantity(item, -item.qty)}
                      activeOpacity={0.75}
                    >
                      <View style={[s.checkbox, s.checkboxActive]}>
                        <AppIcon name="check" size={12} color="#fff" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.serviceName, { color: C.blueText }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        <TouchableOpacity onPress={() => openPriceEdit(item)} activeOpacity={0.6}>
                          <Text style={[s.servicePrice, TABULAR_NUMS]}>
                            R$ {Number(item.price).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}{' '}
                            <Text style={s.servicePriceEdit}>(editar)</Text>
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </TouchableOpacity>
                    <View style={s.stepper}>
                      <TouchableOpacity onPress={() => updateQuantity(item, -1)} style={s.stepBtn}>
                        <Text style={s.stepText}>−</Text>
                      </TouchableOpacity>
                      <Text style={[s.qtyText, TABULAR_NUMS]}>{item.qty}</Text>
                      <TouchableOpacity
                        onPress={() => updateQuantity(item, 1)}
                        style={[s.stepBtn, { backgroundColor: C.blue, borderColor: C.blue }]}
                      >
                        <Text style={[s.stepText, { color: '#fff' }]}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* CATÁLOGO DO USUÁRIO */}
            {loadingCatalog ? (
              <ProposalListSkeleton count={3} />
            ) : filteredServices.length === 0 ? (
              <View style={s.emptyCatalogBox}>
                <Text style={{ color: C.muted, fontSize: 13, textAlign: 'center', lineHeight: 19 }}>
                  {services.length === 0
                    ? 'Nenhum serviço no seu catálogo ainda. Adicione um item avulso acima ou cadastre em Serviços.'
                    : 'Nenhum serviço encontrado para este filtro.'}
                </Text>
              </View>
            ) : (
              <View style={s.servicesCard}>
                {filteredServices.map((item, idx) => {
                  const qty = selectedItems[item.id]?.qty || 0;
                  const displayPrice = selectedItems[item.id]?.price ?? item.price;
                  const isSelected = qty > 0;
                  return (
                    <View
                      key={item.id}
                      style={[
                        s.serviceRow,
                        isSelected && s.serviceRowActive,
                        idx === filteredServices.length - 1 && { borderBottomWidth: 0 },
                      ]}
                    >
                      <TouchableOpacity
                        style={s.serviceLeft}
                        onPress={() => updateQuantity(item, isSelected ? -qty : 1)}
                        activeOpacity={0.75}
                      >
                        <View style={[s.checkbox, isSelected && s.checkboxActive]}>
                          {isSelected && <AppIcon name="check" size={12} color="#fff" />}
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            {isKitItem(item) && <KitBadge />}
                            <Text
                              style={[s.serviceName, { flexShrink: 1 }, isSelected && { color: C.blueText }]}
                              numberOfLines={1}
                            >
                              {item.name}
                            </Text>
                          </View>
                          <TouchableOpacity
                            onPress={() => openPriceEdit(item)}
                            activeOpacity={0.6}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <Text style={[s.servicePrice, TABULAR_NUMS]}>
                              R$ {Number(displayPrice).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              {` / ${normalizeUnit(item.unit)}`}{' '}
                              <Text style={s.servicePriceEdit}>(editar)</Text>
                            </Text>
                          </TouchableOpacity>
                          {isKitItem(item) && <KitComponentsList components={item.components} kitQty={qty || 1} />}
                        </View>
                      </TouchableOpacity>
                      <View style={s.stepper}>
                        <TouchableOpacity onPress={() => updateQuantity(item, -1)} style={s.stepBtn}>
                          <Text style={s.stepText}>−</Text>
                        </TouchableOpacity>
                        <QtyInput
                          qty={qty}
                          allowDecimal={normalizeUnit(item.unit) === 'm'}
                          onCommit={(n) => setQuantity(item, n)}
                        />
                        <TouchableOpacity
                          onPress={() => updateQuantity(item, 1)}
                          style={[s.stepBtn, { backgroundColor: C.blue, borderColor: C.blue }]}
                        >
                          <Text style={[s.stepText, { color: '#fff' }]}>+</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            <TouchableOpacity
              style={[s.btnGhost, { marginTop: 14 }]}
              activeOpacity={0.75}
              onPress={() => router.push('/services')}
            >
              <Text style={s.btnGhostText}>Gerenciar serviços no catálogo →</Text>
            </TouchableOpacity>

            <TechSpecs
              categories={Object.values(selectedItems).map((it: any) => String(it.category || ''))}
              value={techSpecs}
              onChange={setTechSpecs}
            />

            <PhotoPicker value={photoDrafts} onChange={setPhotoDrafts} />

            {/* DESCONTO OPCIONAL */}
            <View style={s.discountCard}>
              <TouchableOpacity
                style={s.accordionHeader}
                onPress={() => setShowDiscountBox((v) => !v)}
                activeOpacity={0.75}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <View style={s.accIconBox}>
                    <AppIcon name="tag" size={14} color={C.blue} />
                  </View>
                  <Text style={s.accordionTitle}>
                    Desconto opcional
                    {discountAmount > 0 ? (
                      <Text style={[{ color: C.greenValue }, TABULAR_NUMS]}>
                        {' '}
                        (- R$ {discountAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})
                      </Text>
                    ) : null}
                  </Text>
                </View>
                <Text style={s.accordionAction}>{showDiscountBox ? 'Recolher ▴' : 'Aplicar ▾'}</Text>
              </TouchableOpacity>
              {showDiscountBox && (
                <View style={{ marginTop: 12 }}>
                  <View style={s.discountModeRow}>
                    <TouchableOpacity
                      style={[s.discountModeBtn, discountMode === 'BRL' && s.discountModeBtnActive]}
                      onPress={() => setDiscountMode('BRL')}
                    >
                      <Text
                        style={[
                          s.discountModeTxt,
                          discountMode === 'BRL' && s.discountModeTxtActive,
                        ]}
                      >
                        Valor (R$)
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[s.discountModeBtn, discountMode === 'PCT' && s.discountModeBtnActive]}
                      onPress={() => setDiscountMode('PCT')}
                    >
                      <Text
                        style={[
                          s.discountModeTxt,
                          discountMode === 'PCT' && s.discountModeTxtActive,
                        ]}
                      >
                        Porcentagem (%)
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <TextInput
                    style={s.inputSmall}
                    value={discountInput}
                    onChangeText={setDiscountInput}
                    keyboardType="numeric"
                    placeholder={discountMode === 'BRL' ? 'Ex: 50,00' : 'Ex: 10'}
                    placeholderTextColor={C.subtle}
                  />
                </View>
              )}
            </View>

            {/* ACORDEÃO DE CONDIÇÕES COMERCIAIS */}
            <View style={s.conditionsCard}>
              <TouchableOpacity
                style={s.accordionHeader}
                onPress={() => setShowConditions((v) => !v)}
                activeOpacity={0.75}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1, paddingRight: 8 }}>
                  <View style={s.accIconBox}>
                    <AppIcon name="sliders" size={14} color={C.blue} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.accordionTitle}>Condições e Observações</Text>
                    <Text style={s.accordionSub} numberOfLines={1}>
                      {validade} · {pagamento} · {prazo}
                      {garantia ? ` · Garantia ${garantia}` : ''}
                    </Text>
                  </View>
                </View>
                <Text style={s.accordionAction}>{showConditions ? 'Recolher ▴' : 'Editar ▾'}</Text>
              </TouchableOpacity>

              {showConditions && (
                <View style={{ marginTop: 14 }}>
                  <View style={s.gridRow}>
                    <View style={s.gridCol}>
                      <Text style={s.miniLabel}>VALIDADE</Text>
                      <TextInput style={s.inputSmall} value={validade} onChangeText={setValidade} />
                    </View>
                    <View style={s.gridCol}>
                      <Text style={s.miniLabel}>PAGAMENTO</Text>
                      <TextInput style={s.inputSmall} value={pagamento} onChangeText={setPagamento} />
                    </View>
                  </View>

                  <View style={s.gridRow}>
                    <View style={s.gridCol}>
                      <Text style={s.miniLabel}>PRAZO</Text>
                      <TextInput style={s.inputSmall} value={prazo} onChangeText={setPrazo} />
                    </View>
                    <View style={s.gridCol}>
                      <Text style={s.miniLabel}>GARANTIA</Text>
                      <TextInput
                        style={s.inputSmall}
                        value={garantia}
                        onChangeText={setGarantia}
                        placeholder="Opcional"
                        placeholderTextColor={C.subtle}
                      />
                    </View>
                  </View>

                  <View>
                    <Text style={s.miniLabel}>OBSERVAÇÕES</Text>
                    <TextInput
                      style={[s.inputObs, { minHeight: 62 }]}
                      placeholder="Ex: Materiais inclusos, garantia de instalação..."
                      value={observacoes}
                      onChangeText={setObservacoes}
                      multiline
                      placeholderTextColor={C.subtle}
                    />
                  </View>
                </View>
              )}
            </View>
          </ResponsiveContainer>
        </ScrollView>

        {/* RODAPÉ FIXO EXECUTIVO */}
        <View style={s.fixedFooter}>
          <ResponsiveContainer maxWidth={780}>
            <TouchableOpacity
              style={s.footerConditionBar}
              onPress={() => setShowConditions((v) => !v)}
              activeOpacity={0.75}
            >
              <Text style={s.footerConditionText} numberOfLines={1}>
                {selectedCount} {selectedCount === 1 ? 'item' : 'itens'} · {validade} · {pagamento}
                {discountAmount > 0 ? ` · Desc. R$ ${discountAmount.toLocaleString('pt-BR')}` : ''}
              </Text>
              <Text style={s.footerConditionLink}>Condições</Text>
            </TouchableOpacity>

            <View style={s.totalBox}>
              <View>
                <Text style={s.totalLabel}>
                  {discountAmount > 0 ? 'TOTAL COM DESCONTO' : 'TOTAL DA PROPOSTA'}
                </Text>
                <Text style={[s.totalValue, TABULAR_NUMS]}>
                  R$ {finalTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </Text>
              </View>
              <TouchableOpacity
                style={s.btnPrimary}
                onPress={handleOpenPreview}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnPrimaryTxt}>Ver proposta →</Text>}
              </TouchableOpacity>
            </View>
          </ResponsiveContainer>
        </View>

        {/* MODAL PREVIEW */}
        <Modal visible={showPreview} animationType="slide">
          <View style={{ flex: 1, backgroundColor: C.canvas }}>
            <PremiumHeader radius={24} maxWidth={620} style={{ paddingBottom: 16 }}>
              <View style={s.previewHeader}>
                <TouchableOpacity onPress={() => setShowPreview(false)} style={s.backBtnBox}>
                  <AppIcon name="chevron-left" size={20} color="#fff" />
                </TouchableOpacity>
                <Text style={s.previewTitleTop}>Preview da Proposta</Text>
                <View style={s.previewPill}>
                  <Text style={s.previewPillTxt}>{validade}</Text>
                </View>
              </View>
            </PremiumHeader>

            <ScrollView style={s.previewScroll} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
              <ResponsiveContainer maxWidth={620}>
                <View style={s.proposalPaper}>
                  <View style={s.paperHeader}>
                    {profile?.logo_url ? (
                      <Image source={{ uri: profile.logo_url }} style={s.logoContainer} />
                    ) : (
                      <BrandLogoFallback />
                    )}
                    <View>
                      <Text style={s.paperBrand}>{companyName}</Text>
                      <Text style={s.paperSubBrand}>Proposta Comercial</Text>
                    </View>
                  </View>

                  <View style={s.paperMetaRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.paperLabel}>PROPOSTA PARA</Text>
                      <Text style={s.paperValue}>{clientName}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={s.paperLabel}>DATA</Text>
                      <Text style={[s.paperValue, TABULAR_NUMS]}>{new Date().toLocaleDateString('pt-BR')}</Text>
                    </View>
                  </View>

                  <View style={s.paperItems}>
                    {buildItemsWithDiscount().map((item: any) => {
                      const lineVal = (Number(item.price) || 0) * (Number(item.qty) || 1);
                      const isDisc = Boolean(item.isDiscount || lineVal < 0);
                      return (
                        <View key={item.id} style={s.paperItemLine}>
                          <Text style={[s.paperItemName, isDisc && { color: C.greenText, fontWeight: '700' }]}>
                            {isDisc
                              ? item.name
                              : `${formatQtyUnit(item.qty, item.unit)} · ${isKitItem(item) ? 'KIT ' : ''}${item.name}`}
                          </Text>
                          <Text style={[s.paperItemPrice, TABULAR_NUMS, isDisc && { color: C.greenText }]}>
                            {isDisc
                              ? `- R$ ${Math.abs(lineVal).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
                              : `R$ ${lineVal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {observacoes.trim().length > 0 && (
                    <View style={s.paperNotesBox}>
                      <Text style={s.paperLabel}>OBSERVAÇÕES</Text>
                      <Text style={s.paperNotesText}>{observacoes}</Text>
                    </View>
                  )}

                  <View style={s.paperTotalRow}>
                    <View>
                      <Text style={s.paperTotalLbl}>INVESTIMENTO TOTAL</Text>
                      {discountAmount > 0 && (
                        <Text style={[{ fontSize: 11, color: '#86EFAC', fontWeight: '600', marginTop: 2 }, TABULAR_NUMS]}>
                          Inclui desconto de R$ {discountAmount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </Text>
                      )}
                    </View>
                    <Text style={[s.paperTotalVal, TABULAR_NUMS]}>
                      R$ {finalTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </Text>
                  </View>

                  <View style={s.paperFooterGrid}>
                    <View style={s.gridItem}>
                      <Text style={s.gridLbl}>Execução</Text>
                      <Text style={s.gridVal}>{prazo}</Text>
                    </View>
                    {garantia.trim().length > 0 && (
                      <View style={s.gridItem}>
                        <Text style={s.gridLbl}>Garantia</Text>
                        <Text style={s.gridVal}>{garantia}</Text>
                      </View>
                    )}
                    <View style={s.gridItem}>
                      <Text style={s.gridLbl}>Pagamento</Text>
                      <Text style={s.gridVal}>{pagamento}</Text>
                    </View>
                  </View>
                </View>

                <TouchableOpacity style={s.btnPdf} onPress={handleExportPDFPreview} disabled={loading || pdfLoading}>
                  <Text style={s.btnPdfTxt}>{pdfLoading ? 'Gerando PDF...' : 'Exportar para PDF'}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={s.btnSend} onPress={() => handleSave(true)} disabled={loading || pdfLoading}>
                  <Text style={s.btnSendTxt}>{loading ? 'Salvando...' : 'Salvar e Enviar Proposta'}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={s.btnSaveOnly} onPress={() => handleSave(false)} disabled={loading || pdfLoading}>
                  <Text style={s.btnSaveOnlyTxt}>Apenas Salvar no Sistema</Text>
                </TouchableOpacity>
              </ResponsiveContainer>
            </ScrollView>
          </View>
        </Modal>

        {/* MODAL DE SUCESSO */}
        <Modal visible={showSuccess} animationType="fade" transparent>
          <View style={s.successOverlay}>
            <View style={s.successCard}>
              <View style={s.successIconCircle}>
                <AppIcon name="check" size={30} color={C.greenValue} />
              </View>
              <Text style={s.successTitle}>Proposta Criada!</Text>
              <Text style={s.successSub}>
                Sua proposta foi salva com sucesso. Escolha como compartilhar com {savedProposalData?.client_name}.
              </Text>

              <TouchableOpacity
                style={[s.btnSend, { width: '100%', marginTop: 0, marginBottom: 12, paddingVertical: 15 }]}
                onPress={() => {
                  const msg = buildProposalWhatsappMessage(savedProposalData, profile);
                  openWhatsApp(msg, savedProposalData?.client_phone);
                }}
              >
                <Text style={s.btnSendTxt}>
                  {savedProposalData?.client_phone
                    ? 'Enviar no WhatsApp do Cliente'
                    : 'Enviar pelo WhatsApp'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.btnPrimary, { width: '100%', marginBottom: 12, alignItems: 'center', paddingVertical: 15 }]}
                onPress={async () => {
                  await Share.share({
                    message: buildProposalShareMessage(savedProposalData, profile),
                  });
                }}
              >
                <Text style={s.btnPrimaryTxt}>Compartilhar Link</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  s.btnSaveOnly,
                  { width: '100%', marginTop: 0, marginBottom: 0, alignItems: 'center', paddingVertical: 14 },
                ]}
                onPress={() => handleExportPdf(savedProposalData)}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color={C.blueText} />
                ) : (
                  <Text style={[s.btnSaveOnlyTxt, { color: C.blueText }]}>Exportar PDF</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={{ paddingVertical: 16, marginTop: 8, width: '100%', alignItems: 'center' }}
                onPress={() => {
                  setShowSuccess(false);
                  router.replace('/proposals');
                  // Depois do primeiro envio: explica e pede permissão de notificação (só Pro recebe push).
                  maybeAskPushPermission(isProActive(profile));
                }}
              >
                <Text style={{ color: C.muted, fontWeight: '700', fontSize: 15 }}>Concluir</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* MODAL ITEM AVULSO */}
        <Modal
          visible={customModalVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setCustomModalVisible(false)}
        >
          <TouchableOpacity
            style={s.priceOverlay}
            activeOpacity={1}
            onPress={() => setCustomModalVisible(false)}
          >
            <TouchableOpacity activeOpacity={1} style={[s.priceSheet, isWide && s.priceSheetWide]}>
              <View style={s.priceSheetHandle} />
              <Text style={s.priceSheetTitle}>Adicionar item avulso</Text>
              <Text style={s.priceSheetSub}>
                Inclua um material ou serviço específico só para esta proposta.
              </Text>

              <Text style={s.miniLabel}>DESCRIÇÃO DO ITEM</Text>
              <TextInput
                style={[s.input, { marginBottom: 14 }]}
                placeholder="Ex: Fonte colmeia 12V 10A"
                value={customItemName}
                onChangeText={setCustomItemName}
                placeholderTextColor={C.subtle}
              />

              <View style={s.gridRow}>
                <View style={s.gridCol}>
                  <Text style={s.miniLabel}>VALOR UNITÁRIO (R$)</Text>
                  <TextInput
                    style={[s.input, { marginBottom: 0 }]}
                    placeholder="85,00"
                    value={customItemPrice}
                    onChangeText={setCustomItemPrice}
                    keyboardType="numeric"
                    placeholderTextColor={C.subtle}
                  />
                </View>
                <View style={{ width: 95 }}>
                  <Text style={s.miniLabel}>QTD</Text>
                  <TextInput
                    style={[s.input, { marginBottom: 0, textAlign: 'center' }]}
                    value={customItemQty}
                    onChangeText={setCustomItemQty}
                    keyboardType="numeric"
                  />
                </View>
              </View>

              <TouchableOpacity
                style={[s.btnPrimary, { marginTop: 20, alignItems: 'center', paddingVertical: 15 }]}
                onPress={handleAddCustomItem}
              >
                <Text style={s.btnPrimaryTxt}>Adicionar à proposta</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={s.priceCancelBtn}
                onPress={() => setCustomModalVisible(false)}
                activeOpacity={0.7}
              >
                <Text style={s.priceCancelTxt}>Cancelar</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>

        {/* MODAL EDIÇÃO DE PREÇO */}
        <Modal
          visible={!!editingService}
          animationType="fade"
          transparent
          onRequestClose={() => setEditingService(null)}
        >
          <TouchableOpacity
            style={s.priceOverlay}
            activeOpacity={1}
            onPress={() => setEditingService(null)}
          >
            <TouchableOpacity activeOpacity={1} style={[s.priceSheet, isWide && s.priceSheetWide]}>
              <View style={s.priceSheetHandle} />
              <Text style={s.priceSheetTitle}>Editar preço</Text>
              <Text style={s.priceSheetSub}>{editingService?.name}</Text>

              <View style={s.priceInputRow}>
                <Text style={s.priceInputPrefix}>R$</Text>
                <TextInput
                  style={[s.priceInput, TABULAR_NUMS]}
                  value={editPrice}
                  onChangeText={setEditPrice}
                  keyboardType="numeric"
                  selectTextOnFocus
                  autoFocus
                />
              </View>

              <TouchableOpacity
                style={s.priceOptionBtn}
                onPress={applyPriceThisProposal}
                activeOpacity={0.8}
              >
                <View style={s.priceOptionIcon}>
                  <AppIcon name="file-text" size={16} color={C.blue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.priceOptionTitle}>Apenas nesta proposta</Text>
                  <Text style={s.priceOptionSub}>O catálogo permanece inalterado</Text>
                </View>
              </TouchableOpacity>

              {!editingService?.isCustom && (
                <TouchableOpacity
                  style={[s.priceOptionBtn, { borderColor: C.blueBorder, backgroundColor: C.blueBg }]}
                  onPress={applyPriceAndSave}
                  disabled={savingPrice}
                  activeOpacity={0.8}
                >
                  <View style={[s.priceOptionIcon, { backgroundColor: C.blue }]}>
                    {savingPrice ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <AppIcon name="save" size={16} color="#fff" />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.priceOptionTitle, { color: C.blue }]}>Salvar no catálogo</Text>
                    <Text style={s.priceOptionSub}>Atualiza o preço para futuros orçamentos</Text>
                  </View>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={s.priceCancelBtn}
                onPress={() => setEditingService(null)}
                activeOpacity={0.7}
              >
                <Text style={s.priceCancelTxt}>Cancelar</Text>
              </TouchableOpacity>
            </TouchableOpacity>
          </TouchableOpacity>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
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
    fontSize: 20,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.3,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  headerSub: { fontSize: 12, color: C.blueA65, marginTop: 1 },
  body: { flex: 1 },
  scrollContent: { padding: 16, paddingBottom: 32 },
  clientCard: {
    backgroundColor: C.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    marginBottom: 18,
    zIndex: 20,
    ...SHADOWS.card,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    textTransform: 'uppercase',
    marginBottom: 10,
    letterSpacing: 0.7,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  customItemPill: {
    backgroundColor: C.blueBg,
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 6,
  },
  customItemPillTxt: { color: C.blue, fontSize: 12, fontWeight: '700' },
  miniLabel: { fontSize: 10, fontWeight: '800', color: C.muted, marginBottom: 4, textTransform: 'uppercase' },
  input: {
    borderWidth: 1.5,
    borderColor: C.borderDark,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 15,
    color: C.ink,
    marginBottom: 10,
    backgroundColor: C.surface,
  },
  inputFocused: {
    borderColor: C.blue,
    backgroundColor: C.white,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    backgroundColor: C.white,
    marginBottom: 10,
    ...SHADOWS.cardSubtle,
  },
  searchInput: { flex: 1, fontSize: 14, color: C.ink, paddingVertical: 2 },
  catChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.borderSubtle,
  },
  catChipActive: { backgroundColor: C.blue, borderColor: C.blue },
  catChipTxt: { fontSize: 12, fontWeight: '600', color: C.muted },
  catChipTxtActive: { color: '#fff', fontWeight: '700' },
  inputSmall: {
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    color: C.ink,
    backgroundColor: C.surface,
  },
  inputObs: {
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 10,
    padding: 11,
    fontSize: 13,
    color: C.ink,
    backgroundColor: C.surface,
  },
  gridRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  gridCol: { flex: 1 },
  servicesCard: {
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
    backgroundColor: C.white,
    overflow: 'hidden',
    ...SHADOWS.card,
  },
  emptyCatalogBox: {
    borderWidth: 1,
    borderColor: C.borderDark,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 22,
    backgroundColor: C.white,
  },
  customHeaderBanner: {
    backgroundColor: C.blueBg,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: C.blueBorder,
  },
  customHeaderBannerTxt: { fontSize: 10, fontWeight: '800', color: C.blueText, letterSpacing: 0.6 },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  serviceRowActive: { backgroundColor: C.blueBg },
  serviceLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 10, paddingRight: 8 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: C.borderDark,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  checkboxActive: { backgroundColor: C.blue, borderColor: C.blue },
  serviceName: { fontSize: 14, fontWeight: '700', color: C.ink },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: C.blue, fontSize: 16, fontWeight: '700' },
  qtyInput: { minWidth: 44, paddingVertical: 2, paddingHorizontal: 4 },
  qtyText: { minWidth: 20, textAlign: 'center', fontSize: 14, fontWeight: '800', color: C.ink },
  discountCard: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
    padding: 14,
    backgroundColor: C.white,
    ...SHADOWS.cardSubtle,
  },
  accIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: C.blueBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discountModeRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  discountModeBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.borderDark,
    alignItems: 'center',
    backgroundColor: C.surface,
  },
  discountModeBtnActive: { backgroundColor: C.blueBg, borderColor: C.blue },
  discountModeTxt: { fontSize: 12, fontWeight: '600', color: C.muted },
  discountModeTxtActive: { color: C.blue, fontWeight: '700' },
  conditionsCard: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
    padding: 14,
    backgroundColor: C.white,
    ...SHADOWS.cardSubtle,
  },
  accordionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  accordionTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  accordionSub: { fontSize: 11, color: C.muted, marginTop: 2 },
  accordionAction: { fontSize: 12, fontWeight: '700', color: C.blue },
  fixedFooter: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderColor: C.borderSubtle,
    paddingBottom: Platform.OS === 'ios' ? 32 : 14,
    ...SHADOWS.floating,
  },
  footerConditionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  footerConditionText: { flex: 1, fontSize: 11, color: C.muted, fontWeight: '500', marginRight: 8 },
  footerConditionLink: { fontSize: 11, color: C.blue, fontWeight: '700' },
  btnGhost: {
    width: '100%',
    borderWidth: 1.5,
    borderColor: C.borderDark,
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 12,
    backgroundColor: C.white,
    alignItems: 'center',
  },
  btnGhostText: { color: C.blue, fontSize: 13, fontWeight: '700' },
  totalBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: C.navy,
    padding: 12,
    paddingLeft: 16,
    borderRadius: 16,
    ...SHADOWS.navyCard,
  },
  totalLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.68)',
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '800',
    color: C.white,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  btnPrimary: {
    backgroundColor: C.blue,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    ...SHADOWS.primaryBtn,
  },
  btnPrimaryTxt: { color: '#fff', fontSize: 14, fontWeight: '700' },
  previewHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  previewTitleTop: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
    flex: 1,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  previewPill: {
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  previewPillTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },
  previewScroll: { flex: 1, backgroundColor: C.canvas },
  proposalPaper: {
    backgroundColor: C.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    overflow: 'hidden',
    marginTop: 6,
    ...SHADOWS.card,
  },
  paperHeader: {
    backgroundColor: C.navy,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  logoContainer: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paperBrand: { color: '#fff', fontSize: 17, fontWeight: '800' },
  paperSubBrand: { color: C.blueA65, fontSize: 11, marginTop: 1 },
  paperMetaRow: { flexDirection: 'row', padding: 20, borderBottomWidth: 1, borderColor: C.borderLight },
  paperLabel: { fontSize: 10, color: C.muted, fontWeight: '800', letterSpacing: 0.7, marginBottom: 4 },
  paperValue: { fontSize: 15, fontWeight: '700', color: C.ink },
  paperItems: { padding: 20 },
  paperItemLine: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10, gap: 10 },
  paperItemName: { fontSize: 14, color: C.ink, flex: 1 },
  paperItemPrice: { fontSize: 14, fontWeight: '700', color: C.ink },
  paperNotesBox: { padding: 20, paddingTop: 0 },
  paperNotesText: { fontSize: 13, color: C.muted, fontStyle: 'italic' },
  paperTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: C.navy,
  },
  paperTotalLbl: {
    fontSize: 11,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.68)',
    letterSpacing: 0.8,
  },
  paperTotalVal: {
    fontSize: 22,
    fontWeight: '800',
    color: C.white,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  paperFooterGrid: {
    flexDirection: 'row',
    backgroundColor: C.surface,
    padding: 16,
    borderTopWidth: 1,
    borderColor: C.borderLight,
  },
  gridItem: { flex: 1 },
  gridLbl: { fontSize: 9, color: C.muted, fontWeight: '800', textTransform: 'uppercase', marginBottom: 2 },
  gridVal: { fontSize: 12, fontWeight: '700', color: C.ink },
  btnPdf: {
    backgroundColor: C.blue,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 20,
    ...SHADOWS.primaryBtn,
  },
  btnPdfTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  btnSend: {
    backgroundColor: C.greenWa,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 12,
    ...SHADOWS.greenBtn,
  },
  btnSendTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  btnSaveOnly: {
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 20,
  },
  btnSaveOnlyTxt: { color: C.muted, fontSize: 14, fontWeight: '600' },
  successOverlay: {
    flex: 1,
    backgroundColor: 'rgba(13,22,38,0.6)',
    justifyContent: 'center',
    padding: 20,
  },
  successCard: {
    backgroundColor: C.white,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    ...SHADOWS.card,
  },
  successIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: C.greenBg,
    borderWidth: 1,
    borderColor: C.greenBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  successTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: C.ink,
    marginBottom: 8,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  successSub: {
    fontSize: 14,
    color: C.muted,
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  servicePrice: { fontSize: 12, color: C.muted, fontWeight: '600', marginTop: 2 },
  servicePriceEdit: { fontSize: 11, color: C.blue, fontWeight: '600' },
  priceOverlay: { flex: 1, backgroundColor: 'rgba(13,22,38,0.55)', justifyContent: 'flex-end' },
  priceSheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 24,
    paddingBottom: Platform.OS === 'ios' ? 40 : 24,
  },
  priceSheetWide: {
    maxWidth: 540,
    width: '100%',
    alignSelf: 'center',
  },
  priceSheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.borderDark,
    alignSelf: 'center',
    marginBottom: 18,
  },
  priceSheetTitle: { fontSize: 18, fontWeight: '800', color: C.ink, marginBottom: 2 },
  priceSheetSub: { fontSize: 13, color: C.muted, marginBottom: 20 },
  priceInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: C.blue,
    borderRadius: 14,
    backgroundColor: C.blueBg,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  priceInputPrefix: { fontSize: 16, fontWeight: '700', color: C.blue, marginRight: 6 },
  priceInput: { flex: 1, fontSize: 22, fontWeight: '800', color: C.ink, paddingVertical: 14 },
  priceOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 16,
    padding: 16,
    marginBottom: 10,
  },
  priceOptionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: C.blueBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  priceOptionTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  priceOptionSub: { fontSize: 11, color: C.muted, marginTop: 2 },
  priceCancelBtn: { alignItems: 'center', paddingVertical: 14, marginTop: 4 },
  priceCancelTxt: { fontSize: 14, fontWeight: '600', color: C.muted },
  suggestionsBox: {
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 14,
    zIndex: 30,
    overflow: 'hidden',
    ...SHADOWS.card,
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  suggestionAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: C.blueBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestionAvatarTxt: { fontSize: 13, fontWeight: '700', color: C.blue },
  suggestionName: { fontSize: 14, fontWeight: '600', color: C.ink },
  suggestionMeta: { fontSize: 11, color: C.muted, marginTop: 1 },
  suggestionNewRow: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: C.borderLight,
    backgroundColor: C.surface,
  },
  suggestionNewTxt: { fontSize: 13, fontWeight: '700', color: C.blue },
  suggestionNewSub: { fontSize: 10, color: C.muted, marginTop: 2 },
});
