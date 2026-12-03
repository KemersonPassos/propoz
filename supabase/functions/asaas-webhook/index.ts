// supabase/functions/asaas-webhook/index.ts
// @ts-ignore
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req: Request) => {
  const supabase = createClient(
    // @ts-ignore
    Deno.env.get("SUPABASE_URL") ?? "",
    // @ts-ignore
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  let body: any = {};
  try {
    // @ts-ignore
    const expectedToken = Deno.env.get("ASAAS_WEBHOOK_TOKEN");
    if (expectedToken) {
      const providedToken = req.headers.get("asaas-access-token");
      if (providedToken !== expectedToken) {
        return new Response(JSON.stringify({ error: "Unauthorized webhook" }), { status: 401 });
      }
    }

    body = await req.json();
    const eventType = String(body?.event || "unknown");

    if (eventType === "PAYMENT_CONFIRMED" || eventType === "PAYMENT_RECEIVED") {
      const customerId = body.payment?.customer ? String(body.payment.customer) : null;
      if (!customerId) {
        return new Response("Missing customer", { status: 400 });
      }

      const { data: profile } = await supabase
        .from("profiles")
        .select("id, email")
        .eq("asaas_customer_id", customerId)
        .maybeSingle();

      if (profile) {
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 30);

        await supabase
          .from("profiles")
          .update({
            plan: "pro",
            plan_expires_at: expiresAt.toISOString(),
          })
          .eq("id", profile.id);
      }

      await supabase.from("webhook_logs").insert([
        {
          provider: "asaas",
          event_type: eventType,
          customer_id: customerId,
          customer_email: profile?.email || null,
          matched_user_id: profile?.id || null,
          status: profile?.id ? "processed" : "unmatched_user",
          payload: body,
        },
      ]);
    } else {
      await supabase.from("webhook_logs").insert([
        {
          provider: "asaas",
          event_type: eventType,
          status: "ignored",
          payload: body,
        },
      ]);
    }

    return new Response("Webhook processado com sucesso", { status: 200 });
  } catch (error: any) {
    try {
      await supabase.from("webhook_logs").insert([
        {
          provider: "asaas",
          event_type: String(body?.event || "unknown"),
          status: "error",
          error_message: error?.message || "Erro desconhecido",
          payload: body,
        },
      ]);
    } catch {}
    return new Response(JSON.stringify({ error: error.message }), { status: 400 });
  }
});
