import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { C } from '../../constants/colors';
import { TABULAR_NUMS } from '../../constants/typography';
import { formatQtyUnit, normalizeComponents } from '../../lib/units';

/** Selo "KIT" ao lado do nome do item. */
export function KitBadge() {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeTxt}>KIT</Text>
    </View>
  );
}

type Props = {
  components: unknown;
  /** Começa aberta (página do cliente) ou fechada (montagem da proposta). */
  initiallyOpen?: boolean;
  /** Quantidade de kits: multiplica os componentes na exibição. */
  kitQty?: number;
};

/** Lista recolhível do que vem dentro do kit. */
export function KitComponentsList({ components, initiallyOpen = false, kitQty = 1 }: Props) {
  const [open, setOpen] = useState(initiallyOpen);
  const list = normalizeComponents(components);
  if (list.length === 0) return null;
  const mult = Math.max(1, Number(kitQty) || 1);

  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        onPress={() => setOpen((v) => !v)}
        activeOpacity={0.7}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Text style={styles.toggle}>
          {open ? '▾' : '▸'} {open ? 'Ocultar' : 'Ver'} o que inclui ({list.length})
        </Text>
      </TouchableOpacity>
      {open && (
        <View style={styles.list}>
          {list.map((c, i) => (
            <Text key={`${c.name}-${i}`} style={[styles.line, TABULAR_NUMS]}>
              • {formatQtyUnit(c.qty * mult, c.unit)} — {c.name}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: C.blue,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    marginRight: 6,
    alignSelf: 'center',
  },
  badgeTxt: { color: '#fff', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  wrap: { marginTop: 4 },
  toggle: { fontSize: 12, fontWeight: '700', color: C.blue },
  list: { marginTop: 4, paddingLeft: 4, gap: 2 },
  line: { fontSize: 12, color: C.slate, lineHeight: 17 },
});
