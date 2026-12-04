// supabase/functions/notify-proposal/index.ts
//
// Chamada SÓ pelo trigger trg_notify_proposal_status_change (pg_net), com o header
// x-propoz-webhook-secret. Regra de plano: só Pro ativo recebe push (abriu e aprovou).
//
// Variáveis de ambiente:
//   NOTIFY_PROPOSAL_SECRET  (obrigatória; mesmo valor de notify_proposal_secret no Vault)
//   EXPO_ACCESS_TOKEN       (opcional; só se "Enhanced push security" estiver ligado no Expo)
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (automáticas)
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

type PushEvent = "viewed" | "approved";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Comparação em tempo constante (não vaza o segredo por tempo de resposta). */
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const len = Math.max(x.length, y.length);
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

function isProActive(profile: any): boolean {
  if (!profile || profile.plan !== "pro") return false;
  if (!profile.plan_expires_at) return true;
  const ms = new Date(profile.plan_expires_at).getTime();
  return Number.isNaN(ms) ? true : ms > Date.now();
}

function formatBRL(value: unknown): string {
  return (Number(value) || 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildMessage(event: PushEvent, proposal: any) {
  const client = String(proposal.client_name || "Seu cliente").trim() || "Seu cliente";
  if (event === "viewed") {
    return {
      title: "Proposta aberta",
      body: `👀 ${client} abriu sua proposta agora — bom momento para chamar no WhatsApp`,
    };
  }
  const value = proposal.value ?? proposal.total_amount;
  return {
    title: "Proposta aprovada",
    body: `🎉 ${client} aprovou sua proposta de R$ ${formatBRL(value)}`,
  };
}

// @ts-ignore
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });

  // 1. Origem: segredo antes de qualquer outra coisa. Sem segredo configurado = recusa.
  // @ts-ignore
  const expected = Deno.env.get("NOTIFY_PROPOSAL_SECRET") ?? "";
  const provided = req.headers.get("x-propoz-webhook-secret") ?? "";
  if (!expected || !provided || !safeEqual(provided, expected)) {
    return json(401, { error: "Unauthorized" });
  }

  const supabase = createClient(
    // @ts-ignore
    Deno.env.get("SUPABASE_URL") ?? "",
    // @ts-ignore
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  const logError = async (message: string, metadata: Record<string, unknown>, userId?: string | null) => {
    try {
      await supabase.from("system_logs").insert([
        { user_id: userId ?? null, platform: "edge", scope: "notify-proposal", message, metadata },
      ]);
    } catch {
      // log não pode derrubar a função
    }
  };

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return json(400, { error: "Invalid JSON" });
  }

  const proposalId = String(payload?.proposal_id || "");
  const event = payload?.event as PushEvent;
  if (!/^[0-9a-f-]{36}$/i.test(proposalId) || (event !== "viewed" && event !== "approved")) {
    return json(400, { error: "Invalid payload" });
  }

  try {
    // 2. Relê do banco: não confia em nada do corpo além do id.
    const { data: proposal, error: propErr } = await supabase
      .from("proposals")
      .select("id, user_id, client_name, value, total_amount, status")
      .eq("id", proposalId)
      .maybeSingle();
    if (propErr) throw propErr;
    if (!proposal) return json(200, { skipped: "proposal_not_found" });

    const expectedStatus = event === "viewed" ? "visualizada" : "fechada";
    if (proposal.status !== expectedStatus) return json(200, { skipped: "status_changed" });

    // 3. Regra de plano: só Pro ativo.
    const { data: profile, error: profErr } = await supabase
      .from("profiles")
      .select("plan, plan_expires_at")
      .eq("id", proposal.user_id)
      .maybeSingle();
    if (profErr) throw profErr;
    if (!isProActive(profile)) return json(200, { skipped: "not_pro" });

    const { data: tokens, error: tokErr } = await supabase
      .from("push_tokens")
      .select("token")
      .eq("user_id", proposal.user_id);
    if (tokErr) throw tokErr;
    if (!tokens || tokens.length === 0) return json(200, { skipped: "no_tokens" });

    // 4. Envia pelo Expo.
    const { title, body } = buildMessage(event, proposal);
    const messages = tokens.map((t: any) => ({
      to: t.token,
      title,
      body,
      sound: "default",
      priority: "high",
      channelId: "propostas",
      data: { proposal_id: proposal.id, event },
    }));

    const headers: Record<string, string> = {
      Accept: "application/json",
      "Content-Type": "application/json",
    };
    // @ts-ignore
    const expoToken = Deno.env.get("EXPO_ACCESS_TOKEN");
    if (expoToken) headers.Authorization = `Bearer ${expoToken}`;

    const res = await fetch(EXPO_PUSH_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(messages),
    });
    const result = await res.json().catch(() => ({}));

    if (!res.ok) {
      await logError(`Expo push HTTP ${res.status}`, { proposal_id: proposal.id, event, result }, proposal.user_id);
      return json(502, { error: "expo_error" });
    }

    // 5. Tickets: remove aparelhos que não existem mais; registra outros erros.
    const tickets: any[] = Array.isArray(result?.data) ? result.data : [];
    const deadTokens: string[] = [];
    const otherErrors: any[] = [];
    tickets.forEach((ticket, i) => {
      if (ticket?.status !== "error") return;
      if (ticket?.details?.error === "DeviceNotRegistered") deadTokens.push(messages[i].to);
      else otherErrors.push({ token_suffix: String(messages[i].to).slice(-6), ticket });
    });

    if (deadTokens.length > 0) {
      await supabase.from("push_tokens").delete().in("token", deadTokens);
    }
    if (otherErrors.length > 0) {
      await logError("Expo push ticket error", { proposal_id: proposal.id, event, errors: otherErrors }, proposal.user_id);
    }

    return json(200, { sent: messages.length - deadTokens.length - otherErrors.length, removed: deadTokens.length });
  } catch (error: any) {
    await logError(error?.message || "Erro desconhecido", { proposal_id: proposalId, event });
    return json(500, { error: "internal_error" });
  }
});
