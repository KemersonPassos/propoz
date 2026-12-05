import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Alert, Linking, Platform } from 'react-native';
import { generateProposalPdfHtml } from './pdfTemplate';
import { reportAppError } from './logger';
import { formatQtyUnit, isKitItem } from './units';
import { supabase } from './supabase';

export const APP_WEB_URL = process.env.EXPO_PUBLIC_APP_URL || 'https://propoz.pages.dev';
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function showAlert(title: string, message?: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(message ? `${title}\n\n${message}` : title);
    return;
  }
  Alert.alert(title, message);
}

export function isProActive(profile: any): boolean {
  if (!profile || profile.plan !== 'pro') return false;
  if (!profile.plan_expires_at) return true;
  const expiresMs = new Date(profile.plan_expires_at).getTime();
  return Number.isNaN(expiresMs) ? true : expiresMs > Date.now();
}

export function getCompanyDisplayName(profile: any, fallback = 'Minha Empresa'): string {
  const company = typeof profile?.company_name === 'string' ? profile.company_name.trim() : '';
  const owner = typeof profile?.owner_name === 'string' ? profile.owner_name.trim() : '';
  return company || owner || fallback;
}

export function buildShareUrl(proposal: any): string {
  const identifier = proposal?.share_id || proposal?.id || '';
  return `${APP_WEB_URL}/view/${identifier}`;
}

export function normalizeWhatsappPhone(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if ((digits.length === 10 || digits.length === 11) && !digits.startsWith('55')) {
    return `55${digits}`;
  }
  return digits;
}

export async function openWhatsApp(message: string, rawPhone?: string | null): Promise<void> {
  const normalizedPhone = normalizeWhatsappPhone(rawPhone);
  const encodedText = encodeURIComponent(message);
  const url = normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encodedText}`
    : `https://wa.me/?text=${encodedText}`;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (!opened) {
      window.location.href = url;
    }
    return;
  }

  try {
    await Linking.openURL(url);
  } catch {
    showAlert('Erro', 'Não foi possível abrir o WhatsApp.');
  }
}

export function buildProposalWhatsappMessage(
  proposal: any,
  profile: any,
  customIntro?: string
): string {
  const companyName = getCompanyDisplayName(profile, 'Nossa Empresa');
  const ownerName = profile?.owner_name?.trim() || 'Consultor';
  const clientName = proposal?.client_name || 'Cliente';
  const totalValue = Number(proposal?.total_value ?? proposal?.value ?? 0);
  const items: any[] = Array.isArray(proposal?.items) ? proposal.items : [];

  let message = `Olá, *${clientName}*!\n`;
  if (customIntro) {
    message += `${customIntro}\n\n`;
  } else {
    message += `Segue a proposta da *${companyName}*:\n\n`;
  }

  if (items.length > 0) {
    items.forEach((sub: any) => {
      const qty = Number(sub.qty) || 1;
      const lineTotal = (Number(sub.price) || 0) * qty;
      if (sub.isDiscount || lineTotal < 0) {
        const absFormatted = Math.abs(lineTotal).toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
        });
        message += `🏷️ ${sub.name}: - R$ ${absFormatted}\n`;
      } else {
        message += `✔️ ${formatQtyUnit(qty, sub.unit)} · ${isKitItem(sub) ? 'Kit ' : ''}${sub.name} - R$ ${lineTotal.toLocaleString('pt-BR', {
          minimumFractionDigits: 2,
        })}\n`;
      }
    });
    message += '\n';
  }

  message += `*Valor Total:* R$ ${totalValue.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
  })}\n\n`;
  message += `🔗 Veja o detalhamento completo aqui: ${buildShareUrl(proposal)}\n\n`;
  message += `Fico à disposição para qualquer dúvida!\nAtt, *${ownerName}*`;

  return message;
}

export function buildProposalShareMessage(proposal: any, profile: any): string {
  const companyName = getCompanyDisplayName(profile, 'Nossa Empresa');
  const total = Number(proposal?.total_value ?? proposal?.value ?? 0);
  const shareUrl = buildShareUrl(proposal);
  return `Olá! Segue a proposta de ${companyName} para ${proposal?.client_name}.\n*Total: R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}*\n\nDetalhes aqui: ${shareUrl}`;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      return copied;
    }
    // Native fallback without deprecated RN Clipboard crash
    const { Share } = await import('react-native');
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}

export function formatRelativeTime(dateStr?: string | null): string {
  if (!dateStr) return 'há pouco';
  const date = new Date(dateStr);
  const ts = date.getTime();
  if (Number.isNaN(ts)) return 'há pouco';

  const diffMs = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'agora mesmo';
  if (mins < 60) return `há ${mins} min`;

  const hours = Math.floor(mins / 60);
  if (hours < 24) return `há ${hours}h`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `há ${days}d`;

  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}

export function parseValidityDays(validity?: string | null): number {
  if (!validity) return 7;
  const match = String(validity).match(/\d+/);
  const parsed = match ? parseInt(match[0], 10) : 7;
  return parsed > 0 ? parsed : 7;
}

export function getValidityStatus(
  createdAt?: string | null,
  validity?: string | null
): { label: string; pillLabel: string; isExpired: boolean; daysLeft: number } {
  const days = parseValidityDays(validity);
  const rawValidity = validity?.trim() || `${days} dias`;

  if (!createdAt) {
    return {
      label: `vence em ${days} dias`,
      pillLabel: `Válida por ${rawValidity}`,
      isExpired: false,
      daysLeft: days,
    };
  }

  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) {
    return {
      label: `vence em ${days} dias`,
      pillLabel: `Válida por ${rawValidity}`,
      isExpired: false,
      daysLeft: days,
    };
  }

  const expiresAt = new Date(created);
  expiresAt.setDate(expiresAt.getDate() + days);

  const msLeft = expiresAt.getTime() - Date.now();
  const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));

  if (daysLeft < 0) {
    const overdue = Math.abs(daysLeft);
    return {
      label: `venceu há ${overdue} ${overdue === 1 ? 'dia' : 'dias'}`,
      pillLabel: `Vencida (${rawValidity})`,
      isExpired: true,
      daysLeft,
    };
  }
  if (daysLeft === 0) {
    return {
      label: 'vence hoje',
      pillLabel: 'Vence hoje',
      isExpired: false,
      daysLeft: 0,
    };
  }
  return {
    label: `vence em ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}`,
    pillLabel: `Válida por ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}`,
    isExpired: false,
    daysLeft,
  };
}

const PDF_TIMEOUT_MS = 20000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Tempo esgotado ao gerar o PDF. Verifique sua conexão e tente de novo.')),
      ms
    );
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

// Remove tudo que obriga o WebView a ir na internet (fontes e imagens remotas).
function stripExternalResources(html: string): string {
  return html
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<img\b[^>]*src=["']https?:[^>]*>/gi, '');
}

export async function exportProposalPdf(proposal: any, profile: any): Promise<void> {
  try {
    const htmlTemplate = generateProposalPdfHtml(proposal, profile);

    if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined') {
      const printWindow = window.open('', '_blank', 'width=860,height=900');
      if (printWindow) {
        printWindow.document.open();
        printWindow.document.write(htmlTemplate);
        printWindow.document.close();
        printWindow.focus();
        // Espera imagens (logo) carregarem antes de abrir o diálogo de impressão/salvar PDF.
        let printed = false;
        const doPrint = () => {
          if (printed) return;
          printed = true;
          printWindow.print();
        };
        if (printWindow.document.readyState === 'complete') {
          setTimeout(doPrint, 150);
        } else {
          printWindow.addEventListener('load', () => setTimeout(doPrint, 150));
          setTimeout(doPrint, 2500); // segurança caso o load não dispare
        }
        return;
      }

      // Fallback via hidden iframe if popup blocked
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(htmlTemplate);
        doc.close();
        setTimeout(() => {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          setTimeout(() => {
            document.body.removeChild(iframe);
          }, 1000);
        }, 350);
        return;
      }
    }

    // O expo-print grava no cache raiz do app, que o expo-sharing não tem permissão de ler
    // ("Not allowed to read file under given URL"). Gera em base64 e grava o PDF no
    // cacheDirectory do expo-file-system, que o expo-sharing sempre consegue ler.
    // No Android o printToFileAsync só resolve depois que o WebView carrega tudo que o HTML
    // pede (Google Fonts, logo, fotos). Em rede ruim isso pode nunca terminar e a tela fica
    // presa em "Processando...". Por isso: limite de tempo e, se estourar, segunda tentativa
    // sem nenhum recurso externo (fontes do sistema, sem imagens).
    let base64: string | undefined;
    try {
      ({ base64 } = await withTimeout(
        Print.printToFileAsync({ html: htmlTemplate, base64: true }),
        PDF_TIMEOUT_MS
      ));
    } catch (firstErr) {
      reportAppError('helpers.exportProposalPdf.firstAttempt', firstErr, { proposalId: proposal?.id });
      ({ base64 } = await withTimeout(
        Print.printToFileAsync({ html: stripExternalResources(htmlTemplate), base64: true }),
        PDF_TIMEOUT_MS
      ));
    }
    if (!base64) throw new Error('Não foi possível gerar o PDF.');

    const safeClient = String(proposal?.client_name || 'cliente')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'cliente';
    const uri = `${FileSystem.cacheDirectory}proposta-${safeClient}-${Date.now()}.pdf`;
    await FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 });

    if (!(await Sharing.isAvailableAsync())) {
      throw new Error('Compartilhamento não disponível neste dispositivo.');
    }
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Compartilhar Proposta',
    });
  } catch (err) {
    reportAppError('helpers.exportProposalPdf', err, { proposalId: proposal?.id });
    throw err;
  }
}

export async function uploadCompanyLogo(userId: string): Promise<string | null> {
  try {
    const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permissionResult.granted) {
      showAlert('Atenção', 'Você precisa dar permissão para acessar a galeria.');
      return null;
    }

    const pickerResult = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.9,
    });

    if (pickerResult.canceled || !pickerResult.assets?.[0]) return null;

    const asset = pickerResult.assets[0];
    const manipResult = await ImageManipulator.manipulateAsync(
      asset.uri,
      [{ resize: { width: 400 } }],
      { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG }
    );

    const fileName = `${userId}-logo.jpg`;

    if (Platform.OS === 'web') {
      const response = await fetch(manipResult.uri);
      const blob = await response.blob();
      const { error: uploadError } = await supabase.storage
        .from('logos')
        .upload(fileName, blob, { contentType: 'image/jpeg', upsert: true });
      if (uploadError) throw uploadError;
    } else {
      const base64 = await FileSystem.readAsStringAsync(manipResult.uri, { encoding: 'base64' });
      const { error: uploadError } = await supabase.storage
        .from('logos')
        .upload(fileName, decode(base64), { contentType: 'image/jpeg', upsert: true });
      if (uploadError) throw uploadError;
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from('logos').getPublicUrl(fileName);

    const finalUrl = `${publicUrl}?t=${Date.now()}`;

    const { error: updateError } = await supabase
      .from('profiles')
      .upsert({
        id: userId,
        logo_url: finalUrl,
        updated_at: new Date().toISOString(),
      });

    if (updateError) throw updateError;
    return finalUrl;
  } catch (err) {
    reportAppError('helpers.uploadCompanyLogo', err, { userId });
    throw err;
  }
}

// ---------- Limite do plano Free (garantido no banco: 20261206_enforce_free_limit.sql) ----------

export const FREE_LIMIT_ERROR = 'LIMITE_FREE_ATINGIDO';

/** Erro que o trigger enforce_free_proposal_limit dispara ao passar do limite. */
export function isFreeLimitError(error: any): boolean {
  const text = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  return text.includes(FREE_LIMIT_ERROR);
}

/** Primeiro instante do mês corrente no fuso America/Sao_Paulo (UTC-3, sem horário de verão). */
export function startOfMonthSaoPaulo(now: Date = new Date()): Date {
  const sp = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return new Date(Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), 1, 3, 0, 0, 0));
}

/** Alerta padrão de limite atingido, com atalho para a tela de upgrade. */
export function showFreeLimitAlert(onUpgrade: () => void, limit?: number | null) {
  const qty = limit && limit > 0 ? `todas as ${limit}` : 'todas as';
  if (Platform.OS === 'web') {
    const goUpgrade =
      typeof window !== 'undefined' &&
      window.confirm(`Você usou ${qty} propostas gratuitas do mês. Deseja fazer upgrade para o plano Pro?`);
    if (goUpgrade) onUpgrade();
    return;
  }
  Alert.alert(
    'Limite de Propostas Atingido',
    `Você usou ${qty} propostas gratuitas do mês. Faça o upgrade para criar de forma ilimitada!`,
    [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Fazer Upgrade', onPress: onUpgrade },
    ]
  );
}

export type ProposalUsage = { used: number; limit: number; is_pro: boolean };

/** Uso do mês pela mesma fonte que o banco usa para bloquear (RPC get_my_proposal_usage). */
export async function fetchMyProposalUsage(): Promise<ProposalUsage | null> {
  const { data, error } = await supabase.rpc('get_my_proposal_usage');
  if (error || !data) return null;
  return {
    used: Number((data as any).used) || 0,
    limit: Number((data as any).limit) || 0,
    is_pro: !!(data as any).is_pro,
  };
}

/**
 * Duplica uma proposta do usuário (o INSERT conta no limite Free).
 * Fotos não são copiadas: o caminho no storage é por proposta.
 */
export async function duplicateProposal(source: any, userId: string, select = '*') {
  const copyPayload: Record<string, any> = {
    user_id: userId,
    client_name: `${source.client_name} (Cópia)`,
    client_id: source.client_id || null,
    items: source.items || [],
    value: Number(source.value) || 0,
    status: 'enviada',
    is_archived: false,
    payment_method: source.payment_method || 'PIX / À vista',
    warranty: source.warranty || '',
    execution_time: source.execution_time || 'Imediato',
    notes: source.notes || '',
    service_type: source.service_type || 'Serviço',
  };
  if (Array.isArray(source.tech_specs) && source.tech_specs.length > 0) {
    copyPayload.tech_specs = source.tech_specs;
  }
  // Opções: a cópia volta para a recomendada como base (a original pode ter sido
  // aprovada com outra) e recomeça sem escolha do cliente.
  if (Array.isArray(source.options) && source.options.length >= 2) {
    copyPayload.options = source.options;
    const rec = source.options.find((o: any) => o?.recommended) || source.options[0];
    copyPayload.items = rec?.items || copyPayload.items;
    copyPayload.value = Number(rec?.value) || copyPayload.value;
  }

  let { data, error } = await supabase
    .from('proposals')
    .insert([{ ...copyPayload, validity: source.validity || '7 dias' }])
    .select(select)
    .single();

  if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('validity'))) {
    const retry = await supabase.from('proposals').insert([copyPayload]).select(select).single();
    data = retry.data;
    error = retry.error;
  }
  // Pro venceu: duplica sem as opções (só a recomendada).
  if (error && copyPayload.options && String(error.message || '').includes('OPCOES_SO_PRO')) {
    delete copyPayload.options;
    const retry = await supabase
      .from('proposals')
      .insert([{ ...copyPayload, validity: source.validity || '7 dias' }])
      .select(select)
      .single();
    data = retry.data;
    error = retry.error;
  }
  return { data: data as any, error };
}
