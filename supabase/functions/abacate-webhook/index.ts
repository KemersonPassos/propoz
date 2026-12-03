// supabase/functions/abacate-webhook/index.ts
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
    const expectedSecret = Deno.env.get("ABACATE_WEBHOOK_SECRET");
    if (expectedSecret) {
      const url = new URL(req.url);
      const providedSecret =
        req.headers.get("x-webhook-secret") ||
        req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
        url.searchParams.get("secret");
      if (providedSecret !== expectedSecret) {
        return new Response(JSON.stringify({ error: "Unauthorized webhook" }), { status: 401 });
      }
    }

    body = await req.json();
    const eventType = String(body?.event || "unknown");

    if (eventType === "billing.paid") {
      const customer = body.data?.customer || {};
      const customerId = customer.id ? String(customer.id) : null;
      const customerEmail = customer.metadata?.email || customer.email || null;

      let targetUserId: string | null = null;

      if (customerId) {
        const { data: userByCustomer } = await supabase
          .from("profiles")
          .select("id")
          .eq("abacate_customer_id", customerId)
          .maybeSingle();
        if (userByCustomer?.id) targetUserId = userByCustomer.id;
      }

      if (!targetUserId && customerEmail) {
        const { data: profileByEmail } = await supabase
          .from("profiles")
          .select("id")
          .ilike("email", String(customerEmail).trim())
          .maybeSingle();
        if (profileByEmail?.id) {
          targetUserId = profileByEmail.id;
        } else {
          const { data: authUsers } = await supabase.auth.admin.listUsers();
          const match = authUsers?.users?.find(
            (u: any) => u.email?.toLowerCase() === String(customerEmail).trim().toLowerCase()
          );
          if (match?.id) targetUserId = match.id;
        }
      }

      if (targetUserId) {
        const expiresAt = new Date();
        expiresAt.setDate(expiresAt.getDate() + 30);

        await supabase
          .from("profiles")
          .update({
            plan: "pro",
            plan_expires_at: expiresAt.toISOString(),
            ...(customerId ? { abacate_customer_id: customerId } : {}),
          })
          .eq("id", targetUserId);
      }

      await supabase.from("webhook_logs").insert([
        {
          provider: "abacatepay",
          event_type: eventType,
          customer_id: customerId,
          customer_email: customerEmail,
          matched_user_id: targetUserId,
          status: targetUserId ? "processed" : "unmatched_user",
          payload: body,
        },
      ]);
    } else {
      await supabase.from("webhook_logs").insert([
        {
          provider: "abacatepay",
          event_type: eventType,
          status: "ignored",
          payload: body,
        },
      ]);
    }

    return new Response("OK", { status: 200 });
  } catch (error: any) {
    try {
      await supabase.from("webhook_logs").insert([
        {
          provider: "abacatepay",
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
