import React, { useState } from 'react';
import { StyleProp, TextInput, TextStyle } from 'react-native';
import { TABULAR_NUMS } from '../../constants/typography';
import { normalizeUnit } from '../../lib/units';

/**
 * Quantidade digitável no contador do item (ex.: 20 m de cabo, 5 câmeras),
 * sem precisar tocar no + várias vezes. Itens em metros aceitam decimal (20,5).
 */
export default function QtyInput({
  qty,
  unit,
  onCommit,
  style,
}: {
  qty: number;
  unit?: string | null;
  onCommit: (n: number) => void;
  style?: StyleProp<TextStyle>;
}) {
  const allowDecimal = normalizeUnit(unit) === 'm';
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
      style={[
        { minWidth: 44, paddingVertical: 2, paddingHorizontal: 4, textAlign: 'center' },
        style,
        TABULAR_NUMS,
      ]}
    />
  );
}
