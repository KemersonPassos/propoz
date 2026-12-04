import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { C } from '../../constants/colors';
import { TECH_SPEC_PRESETS } from '../../constants/techSpecPresets';
import { normalizeCategoryKey } from '../../lib/appConfig';
import { TechSpec, normalizeTechSpecs } from '../../lib/units';

type EditorProps = {
  /** Categorias dos itens escolhidos (para sugerir campos). */
  categories: string[];
  value: TechSpec[];
  onChange: (next: TechSpec[]) => void;
};

/** Seção recolhível "Detalhes técnicos (opcional)" da montagem da proposta. */
export default function TechSpecs({ categories, value, onChange }: EditorProps) {
  const [open, setOpen] = useState(value.length > 0);

  const suggestions = useMemo(() => {
    const used = new Set(value.map((s) => s.label.trim().toLowerCase()));
    const keys = Array.from(new Set(categories.map(normalizeCategoryKey)));
    const labels = keys.flatMap((k) => TECH_SPEC_PRESETS[k] || []);
    return Array.from(new Set(labels)).filter((l) => !used.has(l.toLowerCase()));
  }, [categories, value]);

  const update = (i: number, patch: Partial<TechSpec>) =>
    onChange(value.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));

  const filled = normalizeTechSpecs(value).length;

  return (
    <View style={styles.card}>
      <TouchableOpacity style={styles.header} onPress={() => setOpen((v) => !v)} activeOpacity={0.75}>
        <Text style={styles.title}>
          {open ? '▾' : '▸'} DETALHES TÉCNICOS (OPCIONAL){filled > 0 ? ` · ${filled}` : ''}
        </Text>
      </TouchableOpacity>

      {open && (
        <View>
          <Text style={styles.sub}>Mostre ao cliente que você entende do assunto. Campo vazio não aparece.</Text>

          {value.map((spec, i) => (
            <View key={i} style={styles.row}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                value={spec.label}
                onChangeText={(t) => update(i, { label: t })}
                placeholder="Campo"
                placeholderTextColor={C.subtle}
                maxLength={80}
              />
              <TextInput
                style={[styles.input, { flex: 1.2 }]}
                value={spec.value}
                onChangeText={(t) => update(i, { value: t })}
                placeholder="Valor"
                placeholderTextColor={C.subtle}
                maxLength={200}
              />
              <TouchableOpacity
                onPress={() => onChange(value.filter((_, idx) => idx !== i))}
                style={styles.removeBtn}
                accessibilityLabel="Remover detalhe"
              >
                <Text style={styles.removeTxt}>×</Text>
              </TouchableOpacity>
            </View>
          ))}

          {(suggestions.length > 0 || value.length < 20) && (
            <View style={styles.chips}>
              {suggestions.map((label) => (
                <TouchableOpacity
                  key={label}
                  style={styles.chip}
                  onPress={() => onChange([...value, { label, value: '' }])}
                  activeOpacity={0.78}
                >
                  <Text style={styles.chipTxt}>+ {label}</Text>
                </TouchableOpacity>
              ))}
              {value.length < 20 && (
                <TouchableOpacity
                  style={[styles.chip, styles.chipGhost]}
                  onPress={() => onChange([...value, { label: '', value: '' }])}
                  activeOpacity={0.78}
                >
                  <Text style={styles.chipTxt}>+ Outro campo</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

/** Lista somente leitura (página do cliente / detalhe). Vazia = não aparece. */
export function TechSpecsList({ specs }: { specs: unknown }) {
  const list = normalizeTechSpecs(specs);
  if (list.length === 0) return null;
  return (
    <View>
      <Text style={styles.listTitle}>DETALHES TÉCNICOS</Text>
      {list.map((s, i) => (
        <View key={`${s.label}-${i}`} style={[styles.listRow, i === list.length - 1 && { borderBottomWidth: 0 }]}>
          <Text style={styles.listLabel}>{s.label}</Text>
          <Text style={styles.listValue}>{s.value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 14,
    padding: 14,
    marginTop: 14,
  },
  header: { paddingVertical: 2 },
  title: { fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.6 },
  sub: { fontSize: 12, color: C.muted, marginTop: 6, marginBottom: 10 },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    backgroundColor: '#f8fafc',
    color: C.ink,
  },
  removeBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  removeTxt: { fontSize: 20, color: C.redText, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip: {
    borderWidth: 1,
    borderColor: C.blueBorder,
    backgroundColor: C.blueBg,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  chipGhost: { backgroundColor: '#fff' },
  chipTxt: { fontSize: 12, fontWeight: '700', color: C.blueText },
  listTitle: { fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.8, marginBottom: 6 },
  listRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: C.border,
  },
  listLabel: { flex: 1, fontSize: 13, color: C.muted },
  listValue: { flex: 1, fontSize: 14, fontWeight: '600', color: C.ink, textAlign: 'right' },
});
