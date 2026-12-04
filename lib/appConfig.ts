import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import { KitComponent, normalizeComponents, normalizeUnit } from './units';

export interface AppCategoryConfig {
  id: string;
  title: string;
  desc: string;
  icon: string;
  active: boolean;
}

export interface CatalogTemplateItem {
  id: string;
  category: string;
  name: string;
  description: string;
  suggested_price: number;
  is_active: boolean;
  sort_order: number;
  unit: string;
  is_kit: boolean;
  components: KitComponent[];
}

export interface AppGlobalConfig {
  free_monthly_limit: number;
  pro_price_brl: number;
  checkout_url: string;
  support_whatsapp: string;
  categories: AppCategoryConfig[];
  global_banner_enabled: boolean;
  global_banner_text: string;
  global_banner_url: string;
}

export const DEFAULT_APP_CONFIG: AppGlobalConfig = {
  free_monthly_limit: 5,
  pro_price_brl: 19.9,
  checkout_url: 'https://abacatepay.com/pay/prod_CHdPy16wq0cf3mZ4K1Py23JG',
  support_whatsapp: '5551992731667',
  categories: [
    { id: 'CFTV', title: 'CFTV', desc: 'Câmeras, DVR, NVR, cabeamento', icon: '📷', active: true },
    { id: 'Redes', title: 'Redes', desc: 'Switch, AP, cabeamento estruturado', icon: '🌐', active: true },
    { id: 'Automação', title: 'Automação', desc: 'Intelbras, residencial, central', icon: '🏠', active: true },
    { id: 'Elétrica', title: 'Elétrica', desc: 'Quadros, tomadas, disjuntores', icon: '⚡', active: true },
    { id: 'Outro', title: 'Outro', desc: 'Interfone, fechadura, personalizado', icon: '➕', active: true },
  ],
  global_banner_enabled: false,
  global_banner_text: '',
  global_banner_url: '',
};

type TemplateSeed = Omit<CatalogTemplateItem, 'id' | 'is_active' | 'unit' | 'is_kit' | 'components'> &
  Partial<Pick<CatalogTemplateItem, 'unit' | 'is_kit' | 'components'>>;

const c = (name: string, qty: number, unit = 'un'): KitComponent => ({ name, qty, unit });

// Fallback offline: mesmos dados de catalog_templates (20261130 + 20261207_catalog_kits.sql).
const TEMPLATE_SEEDS: TemplateSeed[] = [
  { category: 'CFTV', name: 'Câmera IP externa', description: 'Instalação unitária', suggested_price: 120, sort_order: 1 },
  { category: 'CFTV', name: 'DVR 8 canais', description: 'Instalação + config', suggested_price: 280, sort_order: 2 },
  { category: 'CFTV', name: 'Cabeamento coaxial', description: 'Por metro instalado', suggested_price: 8, sort_order: 3, unit: 'm' },
  { category: 'Redes', name: 'Ponto de Rede Cat6', description: 'Passagem + conectorização', suggested_price: 85, sort_order: 4, unit: 'ponto' },
  { category: 'Redes', name: 'Configuração de Roteador', description: 'Wi-Fi e Segurança', suggested_price: 150, sort_order: 5 },
  { category: 'Redes', name: 'Switch Gerenciável', description: 'Configuração de VLANs', suggested_price: 300, sort_order: 6 },
  { category: 'Automação', name: 'Interruptor Inteligente', description: 'Instalação em caixa 4x2', suggested_price: 90, sort_order: 7 },
  { category: 'Automação', name: 'Configuração de Hub/Central', description: 'Pareamento de dispositivos', suggested_price: 200, sort_order: 8 },
  { category: 'Elétrica', name: 'Ponto Elétrico / Tomada', description: 'Passagem e acabamento', suggested_price: 95, sort_order: 9, unit: 'ponto' },
  { category: 'Outro', name: 'Instalação de Interfone / Fechadura', description: 'Instalação completa e testes', suggested_price: 220, sort_order: 10 },
  { category: 'Outro', name: 'Visita Técnica / Diagnóstico', description: 'Avaliação e orçamento no local', suggested_price: 120, sort_order: 11 },
  // CFTV
  {
    category: 'CFTV', name: 'Kit 4 câmeras instalado', description: 'Câmeras, DVR, HD, fontes, conectores e mão de obra',
    suggested_price: 1890, sort_order: 12, unit: 'kit', is_kit: true,
    components: [c('Câmera HD 1080p', 4), c('DVR 4 canais', 1), c('HD 1TB para gravação', 1), c('Fonte 12V', 4), c('Conectores BNC/P4', 8), c('Mão de obra de instalação', 1, 'serviço')],
  },
  {
    category: 'CFTV', name: 'Kit 8 câmeras instalado', description: 'Câmeras, DVR, HD, fontes, conectores e mão de obra',
    suggested_price: 3490, sort_order: 13, unit: 'kit', is_kit: true,
    components: [c('Câmera HD 1080p', 8), c('DVR 8 canais', 1), c('HD 2TB para gravação', 1), c('Fonte 12V', 8), c('Conectores BNC/P4', 16), c('Mão de obra de instalação', 1, 'serviço')],
  },
  { category: 'CFTV', name: 'Câmera adicional instalada', description: 'Câmera, fixação, conectores e configuração', suggested_price: 290, sort_order: 14 },
  { category: 'CFTV', name: 'Cabo coaxial/UTP', description: 'Passagem de cabo por metro', suggested_price: 6, sort_order: 15, unit: 'm' },
  { category: 'CFTV', name: 'HD para gravação', description: 'Instalação e formatação no DVR/NVR', suggested_price: 450, sort_order: 16 },
  { category: 'CFTV', name: 'Configuração de acesso remoto no celular', description: 'App no celular do cliente com acesso às câmeras', suggested_price: 80, sort_order: 17 },
  // Redes
  {
    category: 'Redes', name: 'Kit rack 6U organizado', description: 'Rack, patch panel, organizador e mão de obra',
    suggested_price: 1290, sort_order: 18, unit: 'kit', is_kit: true,
    components: [c('Rack 6U', 1), c('Patch panel 24 portas', 1), c('Organizador de cabos', 1), c('Mão de obra de montagem e organização', 1, 'serviço')],
  },
  { category: 'Redes', name: 'Access point instalado e configurado', description: 'Fixação, cabeamento e configuração do Wi-Fi', suggested_price: 250, sort_order: 19 },
  { category: 'Redes', name: 'Certificação/teste de ponto', description: 'Teste com relatório por ponto de rede', suggested_price: 25, sort_order: 20, unit: 'ponto' },
  // Automação
  {
    category: 'Automação', name: 'Kit casa inteligente básico', description: 'Hub, 3 interruptores e configuração no app',
    suggested_price: 1190, sort_order: 21, unit: 'kit', is_kit: true,
    components: [c('Hub/central de automação', 1), c('Interruptor inteligente', 3), c('Configuração no app', 1, 'serviço')],
  },
  { category: 'Automação', name: 'Fechadura digital instalada', description: 'Instalação, ajuste da porta e cadastro de acessos', suggested_price: 350, sort_order: 22 },
  { category: 'Automação', name: 'Configuração de cenas/rotinas', description: 'Cenas e rotinas no app do cliente', suggested_price: 150, sort_order: 23 },
  // Elétrica
  { category: 'Elétrica', name: 'Ponto de tomada/interruptor', description: 'Instalação com acabamento', suggested_price: 90, sort_order: 24, unit: 'ponto' },
  { category: 'Elétrica', name: 'Troca de disjuntor', description: 'Substituição e teste do circuito', suggested_price: 80, sort_order: 25 },
  { category: 'Elétrica', name: 'Instalação de quadro de distribuição', description: 'Montagem, identificação dos circuitos e testes', suggested_price: 650, sort_order: 26 },
  { category: 'Elétrica', name: 'Visita técnica', description: 'Avaliação no local e orçamento', suggested_price: 100, sort_order: 27 },
];

export const DEFAULT_CATALOG_TEMPLATES: CatalogTemplateItem[] = TEMPLATE_SEEDS.map((t, i) => ({
  ...t,
  id: `tpl-${i + 1}`,
  is_active: true,
  unit: t.unit || 'un',
  is_kit: Boolean(t.is_kit),
  components: t.components || [],
}));

const CACHE_KEY = 'propoz_app_config_cache_v1';
const CACHE_TTL_MS = 1000 * 60 * 5; // 5 minutos

let memoryConfig: AppGlobalConfig | null = null;
let memoryConfigTs = 0;

function normalizeConfig(raw: any): AppGlobalConfig {
  const cats = Array.isArray(raw?.categories) && raw.categories.length > 0
    ? raw.categories.map((c: any) => ({
        id: String(c.id || c.title || 'Outro'),
        title: String(c.title || c.id || 'Outro'),
        desc: String(c.desc || ''),
        icon: String(c.icon || '⚡'),
        active: c.active !== false,
      }))
    : DEFAULT_APP_CONFIG.categories;

  return {
    free_monthly_limit: Math.max(1, Number(raw?.free_monthly_limit) || DEFAULT_APP_CONFIG.free_monthly_limit),
    pro_price_brl: Number(raw?.pro_price_brl) > 0 ? Number(raw.pro_price_brl) : DEFAULT_APP_CONFIG.pro_price_brl,
    checkout_url: String(raw?.checkout_url || DEFAULT_APP_CONFIG.checkout_url),
    support_whatsapp: String(raw?.support_whatsapp || DEFAULT_APP_CONFIG.support_whatsapp),
    categories: cats,
    global_banner_enabled: Boolean(raw?.global_banner_enabled),
    global_banner_text: String(raw?.global_banner_text || ''),
    global_banner_url: String(raw?.global_banner_url || ''),
  };
}

export async function clearAppConfigCache(): Promise<void> {
  memoryConfig = null;
  memoryConfigTs = 0;
  try {
    await AsyncStorage.removeItem(CACHE_KEY);
  } catch {}
}

export async function fetchAppConfig(forceRefresh = false): Promise<AppGlobalConfig> {
  if (!forceRefresh && memoryConfig && Date.now() - memoryConfigTs < CACHE_TTL_MS) {
    return memoryConfig;
  }

  if (!forceRefresh) {
    try {
      const cachedRaw = await AsyncStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw);
        if (parsed?.ts && Date.now() - parsed.ts < CACHE_TTL_MS && parsed.data) {
          memoryConfig = normalizeConfig(parsed.data);
          memoryConfigTs = parsed.ts;
          return memoryConfig;
        }
      }
    } catch {}
  }

  try {
    const { data, error } = await supabase
      .from('app_config')
      .select('*')
      .eq('id', 1)
      .maybeSingle();

    if (!error && data) {
      const normalized = normalizeConfig(data);
      memoryConfig = normalized;
      memoryConfigTs = Date.now();
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify({ ts: memoryConfigTs, data: normalized })).catch(() => {});
      return normalized;
    }
  } catch {}

  return memoryConfig || DEFAULT_APP_CONFIG;
}

export async function fetchCatalogTemplates(includeInactive = false): Promise<CatalogTemplateItem[]> {
  try {
    let query = supabase
      .from('catalog_templates')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (!includeInactive) {
      query = query.eq('is_active', true);
    }

    const { data, error } = await query;
    if (!error && Array.isArray(data) && data.length > 0) {
      return data.map((row: any) => ({
        id: String(row.id),
        category: String(row.category || 'Outro'),
        name: String(row.name || ''),
        description: String(row.description || ''),
        suggested_price: Number(row.suggested_price) || 0,
        is_active: row.is_active !== false,
        sort_order: Number(row.sort_order) || 0,
        unit: normalizeUnit(row.unit),
        is_kit: Boolean(row.is_kit),
        components: normalizeComponents(row.components),
      }));
    }
  } catch {}

  return includeInactive
    ? DEFAULT_CATALOG_TEMPLATES
    : DEFAULT_CATALOG_TEMPLATES.filter((t) => t.is_active);
}

export function getEffectiveFreeLimit(profile: any, config?: AppGlobalConfig | null): number {
  const custom = Number(profile?.custom_monthly_limit);
  if (Number.isFinite(custom) && custom > 0) return custom;
  const globalLimit = Number(config?.free_monthly_limit);
  if (Number.isFinite(globalLimit) && globalLimit > 0) return globalLimit;
  return DEFAULT_APP_CONFIG.free_monthly_limit;
}

export function formatBRLPrice(val: number): string {
  return Number(val || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Chave de comparação de categoria: sem acento, maiúscula, sem espaços nas pontas. */
export function normalizeCategoryKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();
}

/** Lê `profiles.service_category` (texto "A, B" ou array) como lista de chaves normalizadas. */
export function parseProfileCategoryKeys(raw: unknown): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',')
      : [];
  return Array.from(new Set(list.map(normalizeCategoryKey).filter(Boolean)));
}

/**
 * Quando o usuário liga uma categoria nova no perfil e ainda não tem nenhum serviço nela,
 * copia os serviços-modelo dessa categoria para o catálogo dele (mesmo fluxo do onboarding).
 * Retorna quantos serviços foram criados.
 */
export async function seedServicesForCategories(userId: string, categories: string[]): Promise<number> {
  const wanted = Array.from(new Set(categories.map(normalizeCategoryKey).filter(Boolean)));
  if (!userId || wanted.length === 0) return 0;

  const { data: existing, error: existingError } = await supabase
    .from('services')
    .select('category')
    .eq('user_id', userId);
  if (existingError) throw existingError;

  const alreadyHas = new Set((existing || []).map((r: any) => normalizeCategoryKey(r.category)));
  const missing = wanted.filter((key) => !alreadyHas.has(key));
  if (missing.length === 0) return 0;

  const templates = await fetchCatalogTemplates();
  const rows = templates
    .filter((t) => missing.includes(normalizeCategoryKey(t.category)))
    .map((t) => ({
      user_id: userId,
      name: t.name,
      description: t.description,
      price: Number(t.suggested_price) || 0,
      category: t.category,
      is_active: true,
      unit: t.unit || 'un',
      is_kit: t.is_kit,
      components: t.components,
    }));
  if (rows.length === 0) return 0;

  const { error } = await supabase.from('services').insert(rows);
  if (error) throw error;
  return rows.length;
}
