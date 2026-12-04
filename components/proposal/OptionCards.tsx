import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { C } from '../../constants/colors';
import { TABULAR_NUMS } from '../../constants/typography';
import { ProposalOption } from '../../lib/proposalOptions';
import { formatQtyUnit } from '../../lib/units';

type Props = {
  options: ProposalOption[];
  selectedId: string | null;
  onSelect?: (id: string) => void;
  /** Depois de aprovada: só a escolhida fica destacada, sem troca. */
  locked?: boolean;
};

const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });

/** Cards lado a lado na página do cliente, com "Recomendado" em destaque. */
export default function OptionCards({ options, selectedId, onSelect, locked }: Props) {
  return (
    <View>
      <Text style={styles.title}>{locked ? 'OPÇÃO ESCOLHIDA' : 'ESCOLHA A OPÇÃO'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {options.map((o) => {
          const selected = o.id === selectedId;
          const dim = locked && !selected;
          const lines = o.items.filter((it: any) => !(it?.isDiscount || Number(it?.price) < 0));
          return (
            <TouchableOpacity
              key={o.id}
              activeOpacity={0.85}
              disabled={locked || !onSelect}
              onPress={() => onSelect?.(o.id)}
              style={[
                styles.card,
                o.recommended && styles.cardRecommended,
                selected && styles.cardSelected,
                dim && { opacity: 0.45 },
              ]}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
            >
              {o.recommended && (
                <View style={styles.badge}>
                  <Text style={styles.badgeTxt}>RECOMENDADO</Text>
                </View>
              )}
              <Text style={styles.label}>{o.label}</Text>
              <Text style={[styles.value, TABULAR_NUMS]}>R$ {brl(o.value)}</Text>
              <View style={styles.items}>
                {lines.slice(0, 6).map((it: any, i: number) => (
                  <Text key={i} style={styles.item} numberOfLines={2}>
                    • {formatQtyUnit(it.qty, it.unit)} · {it.name}
                  </Text>
                ))}
                {lines.length > 6 && <Text style={styles.item}>+ {lines.length - 6} itens</Text>}
              </View>
              <View style={[styles.radio, selected && styles.radioOn]}>
                <Text style={[styles.radioTxt, selected && { color: '#fff' }]}>
                  {selected ? (locked ? 'Aprovada' : 'Selecionada') : 'Escolher'}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.8, marginBottom: 10 },
  row: { gap: 10, paddingBottom: 4 },
  card: {
    width: 200,
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 14,
    padding: 14,
    backgroundColor: '#fff',
  },
  cardRecommended: { borderColor: C.blue, borderWidth: 2 },
  cardSelected: { backgroundColor: C.blueBg },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: C.blue,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginBottom: 6,
  },
  badgeTxt: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  label: { fontSize: 16, fontWeight: '800', color: C.ink },
  value: { fontSize: 20, fontWeight: '800', color: C.blue, marginTop: 4 },
  items: { marginTop: 10, gap: 3, minHeight: 40 },
  item: { fontSize: 12, color: C.slate, lineHeight: 16 },
  radio: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  radioOn: { backgroundColor: C.blue },
  radioTxt: { fontSize: 13, fontWeight: '800', color: C.blue },
});
