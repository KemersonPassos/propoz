import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
import Svg, { Polyline } from 'react-native-svg';
import { KitBadge, KitComponentsList } from '../../components/proposal/KitInfo';
import PremiumHeader from '../../components/ui/PremiumHeader';
import ResponsiveContainer from '../../components/ui/ResponsiveContainer';
import { C, SHADOWS } from '../../constants/colors';
import { FONT_DISPLAY, TABULAR_NUMS } from '../../constants/typography';
import { fetchCatalogTemplates } from '../../lib/appConfig';
import { showAlert } from '../../lib/helpers';
import { supabase } from '../../lib/supabase';

const IconCheck = () => (
  <Svg width={12} height={12} viewBox="0 0 12 12" fill="none">
    <Polyline points="2,6 5,9 10,3" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

export default function SetupServices() {
  const { areas } = useLocalSearchParams<{ areas: string }>();
  const selectedAreas = areas ? areas.split(',') : [];

  const [loading, setLoading] = useState(false);
  const [localServices, setLocalServices] = useState<any[]>([]);
  const [customModalVisible, setCustomModalVisible] = useState(false);

  const [customName, setCustomName] = useState('');
  const [customDesc, setCustomDesc] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customCat, setCustomCat] = useState(selectedAreas[0] || 'Geral');

  useEffect(() => {
    let active = true;
    const normalizedAreas = selectedAreas.map((a) => a.trim().toLowerCase());

    fetchCatalogTemplates().then((templates) => {
      if (!active) return;
      const initialList = templates
        .filter((s) => normalizedAreas.includes(s.category.trim().toLowerCase()))
        .map((s, index) => ({
          category: s.category,
          name: s.name,
          desc: s.description,
          price: String(s.suggested_price),
          unit: s.unit,
          is_kit: s.is_kit,
          components: s.components,
          tempId: Date.now() + index,
          selected: true,
        }));
      setLocalServices(initialList);
    });

    return () => {
      active = false;
    };
  }, []);

  const toggleSelect = (tempId: number) => {
    setLocalServices((prev) => prev.map((s) => (s.tempId === tempId ? { ...s, selected: !s.selected } : s)));
  };

  const updatePrice = (tempId: number, val: string) => {
    setLocalServices((prev) => prev.map((s) => (s.tempId === tempId ? { ...s, price: val } : s)));
  };

  const addCustomService = () => {
    if (!customName || !customPrice) return showAlert('Atenção', 'Preencha o nome e o preço.');
    const newSvc = {
      tempId: Date.now(),
      category: customCat,
      name: customName,
      desc: customDesc || 'Serviço personalizado',
      price: customPrice,
      selected: true,
    };
    setLocalServices((prev) => [...prev, newSvc]);
    setCustomName('');
    setCustomDesc('');
    setCustomPrice('');
    setCustomModalVisible(false);
  };

  const handleFinalize = async () => {
    const toInsert = localServices.filter((s) => s.selected);
    if (toInsert.length === 0) return showAlert('Ops', 'Selecione ao menos um serviço para começar.');

    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Usuário não logado');

      const finalData = toInsert.map((s) => ({
        user_id: user.id,
        name: s.name,
        description: s.desc,
        price: parseFloat(s.price.replace(',', '.')) || 0,
        category: s.category,
        is_active: true,
        unit: s.unit || 'un',
        is_kit: Boolean(s.is_kit),
        components: Array.isArray(s.components) ? s.components : [],
      }));

      const { error: svcError } = await supabase.from('services').insert(finalData);
      if (svcError) throw svcError;

      const { error: profError } = await supabase.from('profiles').upsert({
        id: user.id,
        onboarding_completed: true,
        service_category: selectedAreas.join(','),
      });

      if (profError) {
        console.error('Erro ao atualizar perfil:', profError.message);
        throw new Error('Não foi possível salvar seu progresso. Verifique a segurança do banco.');
      }

      router.replace('/home');
    } catch (e: any) {
      showAlert('Erro ao finalizar', e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <View style={{ flex: 1, backgroundColor: C.canvas }}>
        <PremiumHeader radius={28} maxWidth={620} style={{ paddingBottom: 24 }}>
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: '100%' }]} />
          </View>
          <Text style={s.stepText}>Passo 2 de 2</Text>
          <Text style={s.title}>Seus serviços</Text>
          <Text style={s.subtitle}>Ajuste os preços sugeridos e selecione o que você oferece</Text>
        </PremiumHeader>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={s.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <ResponsiveContainer maxWidth={620}>
            {selectedAreas.map((area) => (
              <View key={area} style={{ marginBottom: 22 }}>
                <Text style={s.categoryLabel}>{area.toUpperCase()}</Text>
                <View style={s.cardGroup}>
                  {localServices
                    .filter((svc) => svc.category === area)
                    .map((svc, idx, arr) => (
                      <View
                        key={svc.tempId}
                        style={[s.svcRow, idx === arr.length - 1 && { borderBottomWidth: 0 }]}
                      >
                        <TouchableOpacity
                          style={[s.checkbox, svc.selected && s.checkboxActive]}
                          onPress={() => toggleSelect(svc.tempId)}
                        >
                          {svc.selected && <IconCheck />}
                        </TouchableOpacity>

                        <View style={{ flex: 1, opacity: svc.selected ? 1 : 0.45, paddingRight: 10 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                            {svc.is_kit && <KitBadge />}
                            <Text style={[s.svcName, { flexShrink: 1 }]}>{svc.name}</Text>
                          </View>
                          <Text style={s.svcDesc}>
                            {svc.desc}
                            {svc.unit && svc.unit !== 'un' && !svc.is_kit ? ` · por ${svc.unit}` : ''}
                          </Text>
                          {svc.is_kit && <KitComponentsList components={svc.components} />}
                        </View>

                        <View style={[s.priceInputWrap, !svc.selected && { opacity: 0.35 }]}>
                          <Text style={s.currency}>R$</Text>
                          <TextInput
                            style={s.input}
                            value={svc.price}
                            onChangeText={(v) => updatePrice(svc.tempId, v)}
                            keyboardType="numeric"
                            editable={svc.selected}
                            selectTextOnFocus
                          />
                        </View>
                      </View>
                    ))}
                </View>
              </View>
            ))}

            <TouchableOpacity style={s.btnGhost} onPress={() => setCustomModalVisible(true)} activeOpacity={0.75}>
              <Text style={s.btnGhostText}>+ Adicionar serviço personalizado</Text>
            </TouchableOpacity>
          </ResponsiveContainer>
        </ScrollView>

        <View style={s.footer}>
          <ResponsiveContainer maxWidth={620}>
            <TouchableOpacity
              style={[
                s.btnPrimary,
                (loading || localServices.filter((svc) => svc.selected).length === 0) && { opacity: 0.55 },
              ]}
              onPress={handleFinalize}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Finalizar e Começar</Text>}
            </TouchableOpacity>
          </ResponsiveContainer>
        </View>

        <Modal
          visible={customModalVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setCustomModalVisible(false)}
        >
          <View style={s.modalOverlay}>
            <View style={s.modalCard}>
              <Text style={s.modalTitle}>Novo Serviço</Text>

              <Text style={s.label}>NOME DO SERVIÇO</Text>
              <TextInput
                style={s.modalInput}
                value={customName}
                onChangeText={setCustomName}
                placeholder="Ex: Instalação de Fechadura"
                placeholderTextColor={C.subtle}
              />

              <Text style={s.label}>DESCRIÇÃO / OBSERVAÇÃO</Text>
              <TextInput
                style={s.modalInput}
                value={customDesc}
                onChangeText={setCustomDesc}
                placeholder="Ex: Inclui configuração no app"
                placeholderTextColor={C.subtle}
              />

              <Text style={s.label}>PREÇO (R$)</Text>
              <TextInput
                style={s.modalInput}
                value={customPrice}
                onChangeText={setCustomPrice}
                keyboardType="numeric"
                placeholder="0,00"
                placeholderTextColor={C.subtle}
              />

              <View style={s.modalActions}>
                <TouchableOpacity style={s.btnCancel} onPress={() => setCustomModalVisible(false)}>
                  <Text style={s.btnCancelText}>Cancelar</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.btnConfirm} onPress={addCustomService}>
                  <Text style={s.btnConfirmText}>Adicionar</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  progressTrack: {
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.18)',
    marginBottom: 14,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
    backgroundColor: '#4ADE80',
  },
  stepText: {
    color: C.blueLt,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  title: {
    color: C.white,
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.4,
    ...(FONT_DISPLAY ? { fontFamily: FONT_DISPLAY } : {}),
  },
  subtitle: { color: C.blueA65, fontSize: 14, marginTop: 6, lineHeight: 20 },
  content: { padding: 20, paddingBottom: 30 },
  categoryLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: C.muted,
    marginBottom: 8,
    letterSpacing: 0.9,
  },
  cardGroup: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.borderSubtle,
    overflow: 'hidden',
    backgroundColor: C.white,
    ...SHADOWS.card,
  },
  svcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: C.borderLight,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    marginRight: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.white,
  },
  checkboxActive: { backgroundColor: C.blue, borderColor: C.blue },
  svcName: { fontSize: 14, fontWeight: '700', color: C.ink },
  svcDesc: { fontSize: 12, color: C.muted, marginTop: 2 },
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.surface,
    borderWidth: 1,
    borderColor: C.borderDark,
    borderRadius: 10,
    paddingHorizontal: 10,
  },
  currency: { fontSize: 12, color: C.muted, marginRight: 4, fontWeight: '600' },
  input: {
    width: 60,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: '800',
    color: C.blue,
    textAlign: 'right',
    ...TABULAR_NUMS,
  },
  btnGhost: {
    width: '100%',
    padding: 15,
    borderRadius: 14,
    borderStyle: 'dashed',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: C.white,
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 24,
  },
  btnGhostText: { color: C.blue, fontSize: 14, fontWeight: '700' },
  footer: {
    padding: 20,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.borderSubtle,
    ...SHADOWS.floating,
  },
  btnPrimary: {
    backgroundColor: C.blue,
    padding: 17,
    borderRadius: 16,
    alignItems: 'center',
    ...SHADOWS.primaryBtn,
  },
  btnText: { color: C.white, fontSize: 16, fontWeight: '700' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(13,22,38,0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: C.white,
    borderRadius: 24,
    padding: 24,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
    ...SHADOWS.card,
  },
  modalTitle: { fontSize: 19, fontWeight: '800', color: C.ink, marginBottom: 14 },
  label: { fontSize: 11, fontWeight: '800', color: C.muted, marginBottom: 6, marginTop: 12 },
  modalInput: {
    borderWidth: 1.5,
    borderColor: C.borderDark,
    borderRadius: 12,
    padding: 12,
    fontSize: 15,
    color: C.ink,
    backgroundColor: C.surface,
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 24 },
  btnCancel: {
    flex: 1,
    padding: 14,
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.borderDark,
  },
  btnCancelText: { color: C.muted, fontWeight: '700' },
  btnConfirm: {
    flex: 1.4,
    backgroundColor: C.blue,
    padding: 14,
    borderRadius: 12,
    alignItems: 'center',
    ...SHADOWS.primaryBtn,
  },
  btnConfirmText: { color: '#fff', fontWeight: '700' },
});
