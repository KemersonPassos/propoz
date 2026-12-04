/**
 * Opções de pacote na mesma proposta (Tarefa 5) — Pro-only (o banco também bloqueia).
 * Formato salvo em proposals.options: [{ id, label, items, value, recommended }].
 * Com opções, proposals.items/value guardam a opção recomendada.
 */
import { useCallback, useState } from 'react';

export type ProposalOption = {
  id: string;
  label: string;
  items: any[];
  value: number;
  recommended: boolean;
};

/** Rascunho na tela: a seleção de itens fica no mesmo formato de `selectedItems`. */
export type OptionDraft = {
  id: string;
  label: string;
  recommended: boolean;
  selected: Record<string, any>;
};

export const DEFAULT_OPTION_LABELS = ['Básico', 'Recomendado', 'Completo'];
export const OPTIONS_PRO_ERROR = 'OPCOES_SO_PRO';

export function isOptionsProError(error: any): boolean {
  const text = `${error?.message || ''} ${error?.details || ''}`;
  return text.includes(OPTIONS_PRO_ERROR);
}

/** Opções válidas (2 ou 3) ou [] — proposta sem opções segue o fluxo antigo. */
export function normalizeOptions(raw: unknown): ProposalOption[] {
  if (!Array.isArray(raw)) return [];
  const list = raw
    .filter((o: any) => o && typeof o.id === 'string')
    .map((o: any) => ({
      id: String(o.id),
      label: String(o.label || 'Opção'),
      items: Array.isArray(o.items) ? o.items : [],
      value: Number(o.value) || 0,
      recommended: Boolean(o.recommended),
    }));
  return list.length >= 2 ? list.slice(0, 3) : [];
}

export function recommendedOption(options: ProposalOption[]): ProposalOption | undefined {
  return options.find((o) => o.recommended) || options[0];
}

export type DiscountMode = 'PCT' | 'BRL';

/** Itens com a linha de desconto (mesma regra da tela de nova proposta) e o total. */
export function computeItemsWithDiscount(
  selected: Record<string, any>,
  mode: DiscountMode,
  rawDiscount: number
): { items: any[]; subtotal: number; discount: number; total: number } {
  const baseItems = Object.values(selected);
  const subtotal = baseItems.reduce(
    (acc: number, item: any) => acc + (Number(item.price) || 0) * (Number(item.qty) || 0),
    0
  );
  let discount = 0;
  if (rawDiscount > 0 && subtotal > 0) {
    const raw = mode === 'PCT' ? (subtotal * Math.min(100, rawDiscount)) / 100 : rawDiscount;
    discount = Math.min(subtotal, Math.round(raw * 100) / 100);
  }
  const items =
    discount > 0
      ? [
          ...baseItems,
          {
            id: '__discount__',
            name: mode === 'PCT' ? `Desconto (${rawDiscount}%)` : 'Desconto comercial',
            price: -discount,
            qty: 1,
            category: 'Desconto',
            isDiscount: true,
          },
        ]
      : baseItems;
  const total = Math.max(0, Math.round((subtotal - discount) * 100) / 100);
  return { items, subtotal, discount, total };
}

/** Itens salvos -> seleção editável (sem a linha de desconto). */
export function selectionFromItems(items: any[]): Record<string, any> {
  const out: Record<string, any> = {};
  (Array.isArray(items) ? items : []).forEach((item: any, idx: number) => {
    if (item?.id === '__discount__' || item?.isDiscount || Number(item?.price) < 0) return;
    const key = String(item?.id || `legacy_${idx}`);
    out[key] = { ...item, id: key, price: Number(item.price) || 0, qty: Number(item.qty) || 1 };
  });
  return out;
}

function newOptionId(i: number) {
  return `opt_${Date.now().toString(36)}_${i}`;
}

/**
 * Estado das opções numa tela que já edita `selectedItems`.
 * A seleção na tela é sempre a da opção ativa; trocar de aba guarda/carrega.
 */
export function useProposalOptions(
  selectedItems: Record<string, any>,
  setSelectedItems: (next: Record<string, any>) => void
) {
  const [drafts, setDrafts] = useState<OptionDraft[]>([]);
  const [active, setActive] = useState(0);
  const enabled = drafts.length > 0;

  /** Duplica a seleção atual em 3 opções; a do meio é a recomendada. */
  const enable = useCallback(() => {
    const ids = DEFAULT_OPTION_LABELS.map((_, i) => newOptionId(i));
    setDrafts(
      DEFAULT_OPTION_LABELS.map((label, i) => ({
        id: ids[i],
        label,
        recommended: i === 1,
        selected: { ...selectedItems },
      }))
    );
    setActive(1);
  }, [selectedItems]);

  /** Volta para proposta simples mantendo a seleção da opção ativa. */
  const disable = useCallback(() => {
    setDrafts([]);
    setActive(0);
  }, []);

  /** Lista com a seleção atual gravada na opção ativa. */
  const withCurrent = useCallback(
    (list: OptionDraft[]) => list.map((d, i) => (i === active ? { ...d, selected: { ...selectedItems } } : d)),
    [active, selectedItems]
  );

  const switchTo = useCallback(
    (index: number) => {
      if (index === active || !drafts[index]) return;
      const saved = withCurrent(drafts);
      setDrafts(saved);
      setSelectedItems({ ...saved[index].selected });
      setActive(index);
    },
    [active, drafts, setSelectedItems, withCurrent]
  );

  const rename = useCallback((index: number, label: string) => {
    setDrafts((prev) => prev.map((d, i) => (i === index ? { ...d, label: label.slice(0, 40) } : d)));
  }, []);

  const setRecommended = useCallback((index: number) => {
    setDrafts((prev) => prev.map((d, i) => ({ ...d, recommended: i === index })));
  }, []);

  /** Remove uma opção (mínimo 2). */
  const remove = useCallback(
    (index: number) => {
      if (drafts.length <= 2) return;
      const saved = withCurrent(drafts);
      const next = saved.filter((_, i) => i !== index);
      if (!next.some((d) => d.recommended)) next[0] = { ...next[0], recommended: true };
      const nextActive = index === active ? 0 : index < active ? active - 1 : active;
      setDrafts(next);
      setActive(nextActive);
      setSelectedItems({ ...next[nextActive].selected });
    },
    [active, drafts, setSelectedItems, withCurrent]
  );

  /** Carrega opções salvas (edição); abre na escolhida pelo cliente ou na recomendada. */
  const load = useCallback(
    (options: ProposalOption[], preferId?: string | null) => {
      if (options.length < 2) return;
      const loaded = options.map((o) => ({
        id: o.id,
        label: o.label,
        recommended: o.recommended,
        selected: selectionFromItems(o.items),
      }));
      const chosenIdx = preferId ? loaded.findIndex((d) => d.id === preferId) : -1;
      const idx = chosenIdx >= 0 ? chosenIdx : Math.max(0, loaded.findIndex((d) => d.recommended));
      setDrafts(loaded);
      setActive(idx);
      setSelectedItems({ ...loaded[idx].selected });
    },
    [setSelectedItems]
  );

  /** Monta o que vai para o banco. Erro em texto quando alguma opção está vazia. */
  const buildPayload = useCallback(
    (mode: DiscountMode, rawDiscount: number): { options: ProposalOption[]; main: ProposalOption } | { error: string } => {
      const current = withCurrent(drafts);
      const options = current.map((d) => {
        const built = computeItemsWithDiscount(d.selected, mode, rawDiscount);
        return {
          id: d.id,
          label: d.label.trim() || 'Opção',
          items: built.items,
          value: built.total,
          recommended: d.recommended,
        };
      });
      const empty = options.find((o) => o.items.length === 0 || o.value <= 0);
      if (empty) return { error: `A opção "${empty.label}" está sem itens ou com valor zero.` };
      const main = recommendedOption(options)!;
      return { options, main };
    },
    [drafts, withCurrent]
  );

  /** Totais por aba (a ativa usa a seleção da tela). */
  const totals = useCallback(
    (mode: DiscountMode, rawDiscount: number) =>
      withCurrent(drafts).map((d) => computeItemsWithDiscount(d.selected, mode, rawDiscount).total),
    [drafts, withCurrent]
  );

  return { drafts, active, enabled, enable, disable, switchTo, rename, setRecommended, remove, load, buildPayload, totals };
}

/** Resumo comparável (ignora o texto da linha de desconto e campos extras dos itens). */
function optionsSignature(options: ProposalOption[]): string {
  return JSON.stringify(
    options.map((o) => ({
      id: o.id,
      label: o.label,
      recommended: o.recommended,
      value: Math.round(Number(o.value) * 100),
      items: o.items.map((it: any) => [
        it?.isDiscount || Number(it?.price) < 0 ? '__discount__' : String(it?.id ?? it?.name ?? ''),
        Number(it?.qty) || 1,
        Math.round((Number(it?.price) || 0) * 100),
      ]),
    }))
  );
}

/** true quando as opções montadas na tela diferem das salvas. */
export function optionsChanged(built: ProposalOption[] | null, saved: unknown): boolean {
  const before = normalizeOptions(saved);
  if (!built || built.length === 0) return before.length > 0;
  return optionsSignature(built) !== optionsSignature(before);
}
