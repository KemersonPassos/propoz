/**
 * Unidades e kits dos itens da proposta.
 * Propostas antigas não têm `unit`, `is_kit` nem `components`: tudo aqui tem fallback.
 */

export type KitComponent = { name: string; qty: number; unit: string };

export const UNIT_OPTIONS = ['un', 'm', 'ponto', 'kit', 'serviço'] as const;

const PLURALS: Record<string, string> = {
  ponto: 'pontos',
  kit: 'kits',
  serviço: 'serviços',
  servico: 'serviços',
  hora: 'horas',
  dia: 'dias',
  rolo: 'rolos',
  caixa: 'caixas',
};

/** Normaliza a unidade salva (inclusive valores antigos como "unidade" e "metro"). */
export function normalizeUnit(unit?: string | null): string {
  const raw = String(unit ?? '').trim().toLowerCase();
  if (!raw || raw === 'unidade' || raw === 'unidades' || raw === 'und' || raw === 'un.') return 'un';
  if (raw === 'metro' || raw === 'metros') return 'm';
  return raw;
}

/** "3 m", "4 pontos", "1 ponto", "2 un", "1 kit". */
export function formatQtyUnit(qty: unknown, unit?: string | null): string {
  const n = Number(qty) || 1;
  const u = normalizeUnit(unit);
  const label = n !== 1 && PLURALS[u] ? PLURALS[u] : u;
  return `${n.toLocaleString('pt-BR')} ${label}`;
}

/** Lista de componentes de um kit, à prova de dado torto. */
export function normalizeComponents(raw: unknown): KitComponent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c: any) => ({
      name: String(c?.name ?? '').trim(),
      qty: Math.max(0, Number(c?.qty) || 1),
      unit: normalizeUnit(c?.unit),
    }))
    .filter((c) => c.name.length > 0);
}

export function isKitItem(item: any): boolean {
  return Boolean(item?.is_kit) && normalizeComponents(item?.components).length > 0;
}

// ---------- Detalhes técnicos (Tarefa 4) ----------

export type TechSpec = { label: string; value: string };

/** Só pares com rótulo e valor preenchidos (vazio não aparece para o cliente). */
export function normalizeTechSpecs(raw: unknown): TechSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((s: any) => ({
      label: String(s?.label ?? '').trim().slice(0, 80),
      value: String(s?.value ?? '').trim().slice(0, 200),
    }))
    .filter((s) => s.label.length > 0 && s.value.length > 0)
    .slice(0, 20);
}
