import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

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

export const DEFAULT_CATALOG_TEMPLATES: CatalogTemplateItem[] = [
  { id: 'tpl-1', category: 'CFTV', name: 'Câmera IP externa', description: 'Instalação unitária', suggested_price: 120, is_active: true, sort_order: 1 },
  { id: 'tpl-2', category: 'CFTV', name: 'DVR 8 canais', description: 'Instalação + config', suggested_price: 280, is_active: true, sort_order: 2 },
  { id: 'tpl-3', category: 'CFTV', name: 'Cabeamento coaxial', description: 'Por metro instalado', suggested_price: 8, is_active: true, sort_order: 3 },
  { id: 'tpl-4', category: 'Redes', name: 'Ponto de Rede Cat6', description: 'Passagem + conectorização', suggested_price: 85, is_active: true, sort_order: 4 },
  { id: 'tpl-5', category: 'Redes', name: 'Configuração de Roteador', description: 'Wi-Fi e Segurança', suggested_price: 150, is_active: true, sort_order: 5 },
  { id: 'tpl-6', category: 'Redes', name: 'Switch Gerenciável', description: 'Configuração de VLANs', suggested_price: 300, is_active: true, sort_order: 6 },
  { id: 'tpl-7', category: 'Automação', name: 'Interruptor Inteligente', description: 'Instalação em caixa 4x2', suggested_price: 90, is_active: true, sort_order: 7 },
  { id: 'tpl-8', category: 'Automação', name: 'Configuração de Hub/Central', description: 'Pareamento de dispositivos', suggested_price: 200, is_active: true, sort_order: 8 },
  { id: 'tpl-9', category: 'Elétrica', name: 'Ponto Elétrico / Tomada', description: 'Passagem e acabamento', suggested_price: 95, is_active: true, sort_order: 9 },
  { id: 'tpl-10', category: 'Outro', name: 'Instalação de Interfone / Fechadura', description: 'Instalação completa e testes', suggested_price: 220, is_active: true, sort_order: 10 },
  { id: 'tpl-11', category: 'Outro', name: 'Visita Técnica / Diagnóstico', description: 'Avaliação e orçamento no local', suggested_price: 120, is_active: true, sort_order: 11 },
];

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
    }));
  if (rows.length === 0) return 0;

  const { error } = await supabase.from('services').insert(rows);
  if (error) throw error;
  return rows.length;
}
