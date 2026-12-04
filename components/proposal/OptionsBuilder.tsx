import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { C } from '../../constants/colors';
import { TABULAR_NUMS } from '../../constants/typography';
import { OptionDraft } from '../../lib/proposalOptions';

type Props = {
  isPro: boolean;
  drafts: OptionDraft[];
  active: number;
  totals: number[];
  onEnable: () => void;
  onDisable: () => void;
  onSwitch: (index: number) => void;
  onRename: (index: number, label: string) => void;
  onRecommend: (index: number) => void;
  onRemove: (index: number) => void;
  onUpgrade: () => void;
};

const brl = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2 });

/** "Oferecer opções ao cliente" (Pro) + abas Básico/Recomendado/Completo. */
export default function OptionsBuilder(props: Props) {
  const { isPro, drafts, active, totals } = props;

  if (drafts.length === 0) {
    return (
      <TouchableOpacity
        style={styles.offerBtn}
        activeOpacity={0.8}
        onPress={isPro ? props.onEnable : props.onUpgrade}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.offerTitle}>Oferecer opções ao cliente</Text>
          <Text style={styles.offerSub}>Básico, Recomendado e Completo — o cliente escolhe e aprova</Text>
        </View>
        {!isPro && (
          <View style={styles.proTag}>
            <Text style={styles.proTagTxt}>PRO</Text>
          </View>
        )}
      </TouchableOpacity>
    );
  }

  const current = drafts[active];

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>OPÇÕES PARA O CLIENTE</Text>
        <TouchableOpacity onPress={props.onDisable} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
          <Text style={styles.link}>Desfazer opções</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabs}>
        {drafts.map((d, i) => {
          const on = i === active;
          return (
            <TouchableOpacity
              key={d.id}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => props.onSwitch(i)}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabLabel, on && styles.tabLabelOn]} numberOfLines={1}>
                {d.recommended ? '★ ' : ''}
                {d.label || 'Opção'}
              </Text>
              <Text style={[styles.tabTotal, TABULAR_NUMS, on && styles.tabLabelOn]}>R$ {brl(totals[i] || 0)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.hint}>
        Os itens abaixo são da opção <Text style={{ fontWeight: '800' }}>{current?.label || 'Opção'}</Text>.
        Troque de aba para montar as outras.
      </Text>

      <View style={styles.editRow}>
        <TextInput
          style={styles.input}
          value={current?.label || ''}
          onChangeText={(t) => props.onRename(active, t)}
          placeholder="Nome da opção"
          placeholderTextColor={C.subtle}
          maxLength={40}
        />
        {!current?.recommended && (
          <TouchableOpacity style={styles.smallBtn} onPress={() => props.onRecommend(active)}>
            <Text style={styles.smallBtnTxt}>★ Recomendar</Text>
          </TouchableOpacity>
        )}
        {drafts.length > 2 && (
          <TouchableOpacity style={[styles.smallBtn, styles.smallBtnDanger]} onPress={() => props.onRemove(active)}>
            <Text style={[styles.smallBtnTxt, { color: C.redText }]}>Remover</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  offerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: C.blue,
    backgroundColor: C.blueBg,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
  },
  offerTitle: { fontSize: 14, fontWeight: '800', color: C.blueText },
  offerSub: { fontSize: 12, color: C.muted, marginTop: 2 },
  proTag: { backgroundColor: C.navy, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  proTagTxt: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  card: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: C.blue,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 11, fontWeight: '800', color: C.muted, letterSpacing: 0.6 },
  link: { fontSize: 12, fontWeight: '700', color: C.redText },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  tabOn: { backgroundColor: C.blue, borderColor: C.blue },
  tabLabel: { fontSize: 12, fontWeight: '800', color: C.blueText },
  tabLabelOn: { color: '#fff' },
  tabTotal: { fontSize: 11, color: C.muted, marginTop: 2 },
  hint: { fontSize: 12, color: C.muted, marginTop: 10 },
  editRow: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 8 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    backgroundColor: '#f8fafc',
    color: C.ink,
  },
  smallBtn: {
    borderWidth: 1,
    borderColor: C.blueBorder,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 8,
    backgroundColor: C.blueBg,
  },
  smallBtnDanger: { borderColor: C.redBorder, backgroundColor: C.redBg },
  smallBtnTxt: { fontSize: 12, fontWeight: '700', color: C.blueText },
});
