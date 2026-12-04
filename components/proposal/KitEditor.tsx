import React from 'react';
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { C } from '../../constants/colors';
import { TABULAR_NUMS } from '../../constants/typography';
import { KitComponent, UNIT_OPTIONS, normalizeUnit } from '../../lib/units';

export type KitDraftComponent = { name: string; qty: string; unit: string };

export function toDraftComponents(list: KitComponent[]): KitDraftComponent[] {
  return list.map((c) => ({ name: c.name, qty: String(c.qty), unit: c.unit }));
}

/** Converte o rascunho da tela no formato salvo em services.components. */
export function fromDraftComponents(list: KitDraftComponent[]): KitComponent[] {
  return list
    .map((c) => ({
      name: c.name.trim(),
      qty: Math.max(1, parseFloat(String(c.qty).replace(',', '.')) || 1),
      unit: normalizeUnit(c.unit),
    }))
    .filter((c) => c.name.length > 0);
}

type Props = {
  unit: string;
  onUnitChange: (unit: string) => void;
  isKit: boolean;
  onIsKitChange: (value: boolean) => void;
  components: KitDraftComponent[];
  onComponentsChange: (list: KitDraftComponent[]) => void;
};

/** Unidade + "É um kit" + lista simples de componentes. Usado no cadastro de serviços. */
export default function KitEditor({
  unit,
  onUnitChange,
  isKit,
  onIsKitChange,
  components,
  onComponentsChange,
}: Props) {
  const current = normalizeUnit(unit);

  const updateAt = (index: number, patch: Partial<KitDraftComponent>) => {
    onComponentsChange(components.map((c, i) => (i === index ? { ...c, ...patch } : c)));
  };

  const toggleKit = (value: boolean) => {
    onIsKitChange(value);
    if (value) {
      onUnitChange('kit');
      if (components.length === 0) onComponentsChange([{ name: '', qty: '1', unit: 'un' }]);
    } else if (current === 'kit') {
      onUnitChange('un');
    }
  };

  return (
    <View>
      <Text style={styles.label}>UNIDADE</Text>
      <View style={styles.chips}>
        {UNIT_OPTIONS.map((u) => {
          const active = current === u;
          return (
            <TouchableOpacity
              key={u}
              onPress={() => onUnitChange(u)}
              style={[styles.chip, active && styles.chipActive]}
              activeOpacity={0.78}
            >
              <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{u}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.switchCard}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={styles.switchTitle}>É um kit</Text>
          <Text style={styles.switchSub}>Entra como uma linha na proposta, com a lista do que inclui</Text>
        </View>
        <Switch
          value={isKit}
          onValueChange={toggleKit}
          trackColor={{ false: '#CBD5E1', true: C.blueBorder }}
          thumbColor={isKit ? C.blue : '#f4f3f4'}
        />
      </View>

      {isKit && (
        <View style={styles.compBox}>
          <Text style={styles.label}>O QUE VEM NO KIT</Text>
          {components.map((c, i) => (
            <View key={i} style={styles.compRow}>
              <TextInput
                style={[styles.input, styles.qtyInput, TABULAR_NUMS]}
                value={c.qty}
                onChangeText={(v) => updateAt(i, { qty: v })}
                keyboardType="numeric"
                placeholder="1"
                placeholderTextColor={C.subtle}
              />
              <TextInput
                style={[styles.input, styles.unitInput]}
                value={c.unit}
                onChangeText={(v) => updateAt(i, { unit: v })}
                placeholder="un"
                placeholderTextColor={C.subtle}
                autoCapitalize="none"
              />
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={c.name}
                onChangeText={(v) => updateAt(i, { name: v })}
                placeholder="Ex: Câmera HD 1080p"
                placeholderTextColor={C.subtle}
              />
              <TouchableOpacity
                onPress={() => onComponentsChange(components.filter((_, idx) => idx !== i))}
                style={styles.removeBtn}
                accessibilityLabel="Remover componente"
              >
                <Text style={styles.removeTxt}>×</Text>
              </TouchableOpacity>
            </View>
          ))}
          <TouchableOpacity
            onPress={() => onComponentsChange([...components, { name: '', qty: '1', unit: 'un' }])}
            activeOpacity={0.75}
          >
            <Text style={styles.addTxt}>+ Adicionar componente</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.6, marginTop: 16, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.blueBorder,
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: C.blue, borderColor: C.blue },
  chipTxt: { fontSize: 13, fontWeight: '700', color: C.blueText },
  chipTxtActive: { color: '#fff' },
  switchCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
  },
  switchTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  switchSub: { fontSize: 12, color: C.muted, marginTop: 2 },
  compBox: { marginTop: 4 },
  compRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#f8fafc',
    color: C.ink,
  },
  qtyInput: { width: 52, textAlign: 'center' },
  unitInput: { width: 64 },
  removeBtn: { paddingHorizontal: 8, paddingVertical: 6 },
  removeTxt: { fontSize: 20, color: C.redText, fontWeight: '700' },
  addTxt: { fontSize: 13, fontWeight: '700', color: C.blue, marginTop: 4 },
});
