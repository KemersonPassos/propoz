import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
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
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import BottomNav from '../components/BottomNav';
import { AppIcon, CategoryVectorIcon } from '../components/ui/Icons';
import PremiumHeader from '../components/ui/PremiumHeader';
import ResponsiveContainer from '../components/ui/ResponsiveContainer';
import { CatalogListSkeleton } from '../components/ui/Skeleton';
import { C, SHADOWS } from '../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../constants/typography';
import { showAlert } from '../lib/helpers';
import { normalizeCategoryKey, parseProfileCategoryKeys } from '../lib/appConfig';
import { supabase } from '../lib/supabase';
import KitEditor, {
  KitDraftComponent,
  fromDraftComponents,
  toDraftComponents,
} from '../components/proposal/KitEditor';
import { KitBadge } from '../components/proposal/KitInfo';
import { isKitItem, normalizeComponents, normalizeUnit } from '../lib/units';

function fmtPrice(price: number): string {
  if (price === 0) return '—';
  return price % 1 === 0
    ? `R$ ${price.toLocaleString('pt-BR')}`
    : `R$ ${price.toFixed(2).replace('.', ',')}`;
}

interface ServiceItem {
  id: string;
  name: string;
  price: number;
  category: string;
  description?: string;
  unit?: string | null;
  is_kit?: boolean;
  components?: unknown;
}

interface SectionData {
  title: string;
  data: ServiceItem[];
}

/** Reescreve a lista de categorias do perfil (`service_category`, texto "A, B"). */
async function updateProfileCategories(
  userId: string,
  transform: (cats: string[]) => string[]
): Promise<void> {
  const { data, error } = await supabase
    .from('profiles')
    .select('service_category')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  // Mantém o formato que o Perfil grava (maiúsculas COM acento); compara sem acento.
  const raw = data?.service_category;
  const current = (Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [])
    .map((c: string) => String(c).trim().toUpperCase())
    .filter(Boolean);
  const seen = new Set<string>();
  const next = transform(current)
    .map((c) => c.trim().toUpperCase())
    .filter((c) => {
      const key = normalizeCategoryKey(c);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const { error: updError } = await supabase
    .from('profiles')
    .update({ service_category: next.join(', '), updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (updError) throw updError;
}

export default function ServicesScreen() {
  const [sections, setSections] = useState<SectionData[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('un');
  const [isKit, setIsKit] = useState(false);
  const [kitComponents, setKitComponents] = useState<KitDraftComponent[]>([]);

  // Gerenciar categoria (renomear / excluir com os serviços dela)
  const [catEdit, setCatEdit] = useState<SectionData | null>(null);
  const [catName, setCatName] = useState('');
  const [catDeleteConfirm, setCatDeleteConfirm] = useState(false);
  const [catSaving, setCatSaving] = useState(false);

  useFocusEffect(
    useCallback(() => {
      fetchServices();
    }, [])
  );

  async function fetchServices() {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) {
        router.replace('/');
        return;
      }

      const [profileRes, servicesRes] = await Promise.all([
        supabase.from('profiles').select('service_category').eq('id', user.id).maybeSingle(),
        supabase
          .from('services')
          .select('*')
          .eq('user_id', user.id)
          .order('category')
          .order('name'),
      ]);

      // As categorias do perfil só definem a ordem: nenhum serviço do usuário fica escondido
      // (a Nova Proposta mostra todos, então esconder aqui deixava o catálogo inconsistente).
      const selectedCategories = parseProfileCategoryKeys(profileRes.data?.service_category);

      if (servicesRes.data) {
        const map: Record<string, ServiceItem[]> = {};

        servicesRes.data.forEach((svc: any) => {
          const rawCat = svc.category || 'GERAL';
          const displayKey = rawCat.trim().toUpperCase();
          if (!map[displayKey]) map[displayKey] = [];
          map[displayKey].push({
            id: svc.id,
            name: svc.name,
            price: Number(svc.price) || 0,
            category: rawCat,
            description: svc.description || '',
          });
        });
        const rank = (key: string) => {
          const idx = selectedCategories.indexOf(normalizeCategoryKey(key));
          return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
        };
        // Categoria marcada no Perfil sem nenhum serviço ainda: aparece vazia,
        // para o usuário ver que ela existe e poder cadastrar o primeiro serviço nela.
        const rawProfileCats = profileRes.data?.service_category;
        const profileCats: string[] = (
          Array.isArray(rawProfileCats)
            ? rawProfileCats
            : typeof rawProfileCats === 'string'
              ? rawProfileCats.split(',')
              : []
        )
          .map((c: string) => String(c).trim().toUpperCase())
          .filter(Boolean);
        const existingKeys = new Set(Object.keys(map).map(normalizeCategoryKey));
        profileCats.forEach((cat) => {
          const key = normalizeCategoryKey(cat);
          if (!existingKeys.has(key)) {
            existingKeys.add(key);
            map[cat] = [];
          }
        });

        const sectionList: SectionData[] = Object.keys(map)
          .sort((x, y) => rank(x) - rank(y) || x.localeCompare(y, 'pt-BR'))
          .map((key) => ({ title: key, data: map[key] }));
        setSections(sectionList);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    if (!name.trim() || !price.trim()) return showAlert('Ops', 'Preencha o nome e o preço.');
    if (!category.trim()) return showAlert('Ops', 'Preencha a categoria.');

    setSaving(true);
    const components = isKit ? fromDraftComponents(kitComponents) : [];
    if (isKit && components.length === 0) {
      setSaving(false);
      return showAlert('Ops', 'Adicione ao menos um item ao kit.');
    }
    const payload = {
      name: name.trim(),
      price: parseFloat(price.replace(',', '.')) || 0,
      category: category.trim(),
      description: description.trim(),
      is_active: true,
      unit: normalizeUnit(unit),
      is_kit: isKit,
      components,
    };

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;

      const { error } = id
        ? await supabase.from('services').update(payload).eq('id', id).eq('user_id', user.id)
        : await supabase.from('services').insert([{ ...payload, user_id: user.id }]);
      if (error) throw error;
      setModalVisible(false);
      resetForm();
      fetchServices();
    } catch {
      showAlert('Erro', 'Não foi possível salvar o serviço.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteService() {
    const serviceId = deleteConfirmId;
    if (!serviceId) return;
    setDeleteConfirmId(null);
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const user = session?.user;
    if (user) {
      await supabase.from('services').delete().eq('id', serviceId).eq('user_id', user.id);
      setModalVisible(false);
      resetForm();
      fetchServices();
    }
  }

  const openCategoryEdit = (section: SectionData) => {
    setCatEdit(section);
    setCatName(section.title);
    setCatDeleteConfirm(false);
  };

  const closeCategoryEdit = () => {
    if (catSaving) return;
    setCatEdit(null);
    setCatDeleteConfirm(false);
  };

  async function handleRenameCategory() {
    if (!catEdit) return;
    const newName = catName.trim().toUpperCase();
    if (!newName) return showAlert('Ops', 'Digite o nome da categoria.');
    if (newName === catEdit.title) return closeCategoryEdit();

    setCatSaving(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;

      const ids = catEdit.data.map((svc) => svc.id);
      if (ids.length > 0) {
        const { error } = await supabase
          .from('services')
          .update({ category: newName })
          .in('id', ids)
          .eq('user_id', user.id);
        if (error) throw error;
      }

      const oldKey = normalizeCategoryKey(catEdit.title);
      await updateProfileCategories(user.id, (cats) =>
        cats.map((c) => (normalizeCategoryKey(c) === oldKey ? newName : c))
      );

      setCatEdit(null);
      fetchServices();
    } catch {
      showAlert('Erro', 'Não foi possível renomear a categoria.');
    } finally {
      setCatSaving(false);
    }
  }

  async function handleDeleteCategory() {
    if (!catEdit) return;
    setCatSaving(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user;
      if (!user) return;

      const ids = catEdit.data.map((svc) => svc.id);
      if (ids.length > 0) {
        const { error } = await supabase.from('services').delete().in('id', ids).eq('user_id', user.id);
        if (error) throw error;
      }

      const oldKey = normalizeCategoryKey(catEdit.title);
      await updateProfileCategories(user.id, (cats) =>
        cats.filter((c) => normalizeCategoryKey(c) !== oldKey)
      );

      setCatEdit(null);
      setCatDeleteConfirm(false);
      fetchServices();
    } catch {
      showAlert('Erro', 'Não foi possível excluir a categoria.');
    } finally {
      setCatSaving(false);
    }
  }

  const resetForm = () => {
    setId(null);
    setName('');
    setPrice('');
    setCategory('');
    setDescription('');
    setUnit('un');
    setIsKit(false);
    setKitComponents([]);
  };

  const openEdit = (item: ServiceItem) => {
    setId(item.id);
    setName(item.name);
    setPrice(item.price > 0 ? item.price.toString() : '');
    setCategory(item.category || 'Geral');
    setDescription(item.description || '');
    setUnit(normalizeUnit(item.unit));
    setIsKit(Boolean(item.is_kit));
    setKitComponents(toDraftComponents(normalizeComponents(item.components)));
    setModalVisible(true);
  };

  return (
    <View style={s.container}>
      <PremiumHeader radius={28} maxWidth={780}>
        <View style={s.headerRow}>
          <View>
            <Text style={s.headerTitle}>Meus serviços</Text>
            <Text style={s.headerSub}>Usados na criação rápida de propostas</Text>
          </View>
          <TouchableOpacity
            style={s.btnNew}
            onPress={() => {
              resetForm();
              setModalVisible(true);
            }}
            activeOpacity={0.85}
          >
            <AppIcon name="plus" size={16} color={C.white} />
            <Text style={s.btnNewText}>Novo</Text>
          </TouchableOpacity>
        </View>
      </PremiumHeader>

      {loading ? (
        <View style={{ flex: 1, paddingHorizontal: 18, paddingTop: 18 }}>
          <ResponsiveContainer maxWidth={780}>
            <CatalogListSkeleton groups={2} />
          </ResponsiveContainer>
        </View>
      ) : sections.length === 0 ? (
        <View style={s.emptyBox}>
          <ResponsiveContainer maxWidth={520}>
            <View style={s.emptyCard}>
              <View style={s.emptyIconBox}>
                <AppIcon name="grid" size={22} color={C.blue} />
              </View>
              <Text style={s.emptyTitle}>Catálogo vazio</Text>
              <Text style={s.emptyTxt}>
                Seu catálogo está vazio para as categorias selecionadas no seu perfil.
              </Text>
              <TouchableOpacity
                style={[s.btnSave, { marginTop: 18, width: '100%' }]}
                onPress={() => {
                  resetForm();
                  setModalVisible(true);
                }}
              >
                <Text style={s.btnSaveTxt}>+ Cadastrar primeiro serviço</Text>
              </TouchableOpacity>
            </View>
          </ResponsiveContainer>
        </View>
      ) : (
        <ScrollView contentContainerStyle={s.listContent} showsVerticalScrollIndicator={false}>
          <ResponsiveContainer maxWidth={780}>
            {sections.map((section) => (
              <View key={section.title} style={{ marginBottom: 16 }}>
                <View style={s.sectionHeaderRow}>
                  <Text style={[s.sectionLabel, { flex: 1 }]} numberOfLines={1}>
                    {section.title}
                  </Text>
                  <TouchableOpacity
                    onPress={() => openCategoryEdit(section)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    activeOpacity={0.7}
                  >
                    <Text style={s.sectionEdit}>Editar</Text>
                  </TouchableOpacity>
                </View>
                <View style={s.cardGroup}>
                  {section.data.length === 0 && (
                    <TouchableOpacity
                      style={[s.serviceRow, { borderBottomWidth: 0 }]}
                      onPress={() => {
                        resetForm();
                        setCategory(section.title);
                        setModalVisible(true);
                      }}
                      activeOpacity={0.75}
                    >
                      <View style={s.serviceInfo}>
                        <Text style={s.serviceDesc}>Nenhum serviço nesta categoria ainda.</Text>
                        <Text style={[s.sectionEdit, { marginTop: 4 }]}>+ Adicionar serviço</Text>
                      </View>
                    </TouchableOpacity>
                  )}
                  {section.data.map((item, idx, arr) => (
                    <TouchableOpacity
                      key={item.id}
                      style={[s.serviceRow, idx === arr.length - 1 && { borderBottomWidth: 0 }]}
                      onPress={() => openEdit(item)}
                      activeOpacity={0.75}
                    >
                      <View style={s.serviceIconSm}>
                        <CategoryVectorIcon
                          categoryOrIcon={item.category}
                          serviceName={item.name}
                          size={16}
                          color={C.blue}
                        />
                      </View>
                      <View style={s.serviceInfo}>
                        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                          {isKitItem(item) && <KitBadge />}
                          <Text style={[s.serviceName, { flexShrink: 1 }]} numberOfLines={1}>
                            {item.name}
                          </Text>
                        </View>
                        <Text style={s.serviceDesc} numberOfLines={1}>
                          {item.description || 'serviço'}
                        </Text>
                      </View>
                      <View style={s.servicePriceBox}>
                        <Text style={[s.servicePrice, TABULAR_NUMS]}>{fmtPrice(item.price)}</Text>
                        <Text style={s.serviceUnit}>/ unidade</Text>
                      </View>
                      <View style={{ marginLeft: 8 }}>
                        <AppIcon name="chevron-right" size={16} color="#CBD5E1" />
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
            <TouchableOpacity
              style={s.btnGhost}
              onPress={() => {
                resetForm();
                setModalVisible(true);
              }}
              activeOpacity={0.75}
            >
              <Text style={s.btnGhostText}>+ Adicionar novo serviço</Text>
            </TouchableOpacity>
          </ResponsiveContainer>
        </ScrollView>
      )}

      {/* ── EDIT/NEW MODAL ── */}
      <Modal visible={modalVisible} animationType="slide">
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <SafeAreaView style={{ flex: 1, backgroundColor: C.canvas }}>
            <View style={s.modalHeader}>
              <View style={s.modalHeaderInner}>
                <Text style={s.modalTitle}>{id ? 'Editar Serviço' : 'Novo Serviço'}</Text>
                <TouchableOpacity onPress={() => setModalVisible(false)}>
                  <Text style={s.cancelTxt}>Cancelar</Text>
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView contentContainerStyle={{ padding: 20 }}>
              <ResponsiveContainer maxWidth={560}>
                <Text style={s.label}>NOME DO SERVIÇO</Text>
                <TextInput
                  style={s.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="Ex: Câmera IP externa"
                  placeholderTextColor={C.subtle}
                />

                <Text style={s.label}>DESCRIÇÃO CURTA</Text>
                <TextInput
                  style={s.input}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Ex: instalação unitária"
                  placeholderTextColor={C.subtle}
                />

                <Text style={s.label}>PREÇO PADRÃO (R$)</Text>
                <TextInput
                  style={[s.input, TABULAR_NUMS]}
                  value={price}
                  onChangeText={setPrice}
                  keyboardType="numeric"
                  placeholder="0"
                  placeholderTextColor={C.subtle}
                />

                <KitEditor
                  unit={unit}
                  onUnitChange={setUnit}
                  isKit={isKit}
                  onIsKitChange={setIsKit}
                  components={kitComponents}
                  onComponentsChange={setKitComponents}
                />

                <Text style={s.label}>CATEGORIA</Text>
                <TextInput
                  style={s.input}
                  value={category}
                  onChangeText={setCategory}
                  placeholder="Ex: CFTV, Redes..."
                  placeholderTextColor={C.subtle}
                  autoCapitalize="characters"
                />
                {sections.length > 0 && (
                  <View style={s.chipsWrap}>
                    {sections.map((sec) => {
                      const active = category.trim().toUpperCase() === sec.title;
                      return (
                        <TouchableOpacity
                          key={sec.title}
                          onPress={() => setCategory(sec.title)}
                          style={[s.catChip, active && s.catChipActive]}
                          activeOpacity={0.78}
                        >
                          <Text style={[s.catChipTxt, active && s.catChipTxtActive]}>{sec.title}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}

                <TouchableOpacity style={s.btnSave} onPress={handleSave} disabled={saving}>
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={s.btnSaveTxt}>Salvar no Catálogo</Text>
                  )}
                </TouchableOpacity>

                {id && (
                  <TouchableOpacity style={s.btnDel} onPress={() => setDeleteConfirmId(id)}>
                    <Text style={s.btnDelTxt}>Excluir serviço</Text>
                  </TouchableOpacity>
                )}
              </ResponsiveContainer>
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={!!deleteConfirmId}
        animationType="fade"
        transparent
        onRequestClose={() => setDeleteConfirmId(null)}
      >
        <View style={s.confirmOverlay}>
          <View style={s.confirmCard}>
            <Text style={s.confirmTitle}>Excluir serviço?</Text>
            <Text style={s.confirmSub}>Deseja remover este serviço do seu catálogo?</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
              <TouchableOpacity style={s.confirmCancelBtn} onPress={() => setDeleteConfirmId(null)}>
                <Text style={s.confirmCancelTxt}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity style={s.confirmDeleteBtn} onPress={confirmDeleteService}>
                <Text style={s.confirmDeleteTxt}>Excluir</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── GERENCIAR CATEGORIA ── */}
      <Modal visible={!!catEdit} animationType="fade" transparent onRequestClose={closeCategoryEdit}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={s.confirmOverlay}
        >
          <View style={s.confirmCard}>
            {catDeleteConfirm ? (
              <>
                <Text style={s.confirmTitle}>Excluir categoria {catEdit?.title}?</Text>
                <Text style={s.confirmSub}>
                  {catEdit?.data.length === 0
                    ? 'Esta categoria ainda não tem serviços.'
                    : catEdit?.data.length === 1
                      ? 'O serviço desta categoria também será removido do seu catálogo.'
                      : `Os ${catEdit?.data.length} serviços desta categoria também serão removidos do seu catálogo.`}{' '}
                  Propostas já criadas não mudam.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
                  <TouchableOpacity
                    style={s.confirmCancelBtn}
                    onPress={() => setCatDeleteConfirm(false)}
                    disabled={catSaving}
                  >
                    <Text style={s.confirmCancelTxt}>Voltar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={s.confirmDeleteBtn}
                    onPress={handleDeleteCategory}
                    disabled={catSaving}
                  >
                    {catSaving ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={s.confirmDeleteTxt}>Excluir</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={s.confirmTitle}>Editar categoria</Text>
                <Text style={s.label}>NOME DA CATEGORIA</Text>
                <TextInput
                  style={s.input}
                  value={catName}
                  onChangeText={setCatName}
                  placeholder="Ex: CFTV"
                  placeholderTextColor={C.subtle}
                  autoCapitalize="characters"
                />
                <Text style={[s.confirmSub, { fontSize: 12, marginTop: 8 }]}>
                  Se já existir uma categoria com esse nome, os serviços são juntados nela.
                </Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
                  <TouchableOpacity
                    style={s.confirmCancelBtn}
                    onPress={closeCategoryEdit}
                    disabled={catSaving}
                  >
                    <Text style={s.confirmCancelTxt}>Cancelar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.confirmDeleteBtn, { backgroundColor: C.blue }]}
                    onPress={handleRenameCategory}
                    disabled={catSaving}
                  >
                    {catSaving ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={s.confirmDeleteTxt}>Salvar</Text>
                    )}
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  style={s.btnDel}
                  onPress={() => setCatDeleteConfirm(true)}
                  disabled={catSaving}
                >
                  <Text style={s.btnDelTxt}>Excluir categoria</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BottomNav active="services" />
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.canvas },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: C.white,
    letterSpacing: -0.4,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  headerSub: { fontSize: 12, color: C.blueA65, marginTop: 3 },
  btnNew: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.glassFill,
    borderWidth: 1,
    borderColor: C.glassBorder,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    gap: 5,
  },
  btnNewText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  listContent: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 40 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    marginTop: 6,
  },
  sectionEdit: { fontSize: 12, fontWeight: '700', color: C.blue },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.borderDark,
    backgroundColor: C.white,
  },
  catChipActive: { backgroundColor: C.blue, borderColor: C.blue },
  catChipTxt: { fontSize: 12, fontWeight: '700', color: C.muted },
  catChipTxtActive: { color: C.white },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  cardGroup: {
    borderWidth: 1,
    borderColor: C.borderSubtle,
    borderRadius: 18,
    paddingHorizontal: 14,
    backgroundColor: C.white,
    ...SHADOWS.card,
  },
  serviceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  serviceIconSm: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: C.blueBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  serviceInfo: { flex: 1, paddingRight: 8 },
  serviceName: { fontSize: 14, fontWeight: '700', color: C.ink },
  serviceDesc: { fontSize: 12, color: C.muted, marginTop: 1 },
  servicePriceBox: { alignItems: 'flex-end' },
  servicePrice: { fontSize: 14, fontWeight: '700', color: C.blue },
  serviceUnit: { fontSize: 10, color: C.subtle, marginTop: 1 },
  emptyBox: { flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center' },
  emptyCard: {
    backgroundColor: C.white,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    alignItems: 'center',
    ...SHADOWS.card,
  },
  emptyIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: C.blueBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: C.ink, marginBottom: 4 },
  emptyTxt: { color: C.muted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  btnGhost: {
    width: '100%',
    padding: 15,
    borderRadius: 14,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: C.white,
    alignItems: 'center',
    marginTop: 8,
  },
  btnGhostText: { color: C.blue, fontSize: 13, fontWeight: '700' },

  modalHeader: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: C.white,
    borderBottomWidth: 1,
    borderBottomColor: C.borderSubtle,
  },
  modalHeaderInner: {
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  cancelTxt: { color: C.muted, fontWeight: '700', fontSize: 14 },
  label: { fontSize: 11, fontWeight: '800', color: C.muted, marginBottom: 7, marginTop: 18, letterSpacing: 0.6 },
  input: {
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.borderDark,
    borderRadius: 14,
    padding: 14,
    fontSize: 15,
    color: C.ink,
  },
  btnSave: {
    backgroundColor: C.blue,
    borderRadius: 14,
    padding: 17,
    alignItems: 'center',
    marginTop: 28,
    ...SHADOWS.primaryBtn,
  },
  btnSaveTxt: { color: '#fff', fontSize: 15, fontWeight: '700' },
  btnDel: { padding: 16, alignItems: 'center', marginTop: 8 },
  btnDelTxt: { color: C.redText, fontWeight: '700', fontSize: 14 },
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
