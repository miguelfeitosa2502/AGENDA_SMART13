import webpush from "npm:web-push@3.6.7";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Método não permitido" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return json({ error: "Configuração Supabase ausente" }, 500);

  const sb = createClient(url, serviceKey, { auth: { persistSession: false } });
  const token = req.headers.get("x-cron-token") || "";
  const { data: authorized, error: authError } = await sb.rpc("lembretes_validar_cron", { p_token: token });
  if (authError || authorized !== true) return json({ error: "Não autorizado" }, 401);

  const { data: vapid, error: configError } = await sb.rpc("push_vapid_config");
  if (configError || !vapid?.public_key || !vapid?.private_key || !vapid?.subject) {
    console.error("Configuração VAPID ausente ou inacessível", configError?.message || "");
    return json({ error: "Configuração VAPID ausente no Vault" }, 500);
  }

  webpush.setVapidDetails(vapid.subject, vapid.public_key, vapid.private_key);

  const now = new Date().toISOString();
  const { data: due, error } = await sb
    .from("lembretes")
    .select("id,user_id,titulo,mensagem,disparar_em,compromisso_id,tarefa_id")
    .eq("status", "pendente")
    .eq("canal", "app")
    .lte("disparar_em", now)
    .order("disparar_em", { ascending: true })
    .limit(200);

  if (error) return json({ error: error.message }, 500);

  let sent = 0;
  let failed = 0;
  let expired = 0;
  let withoutSubscription = 0;

  for (const reminder of due || []) {
    const { data: subscriptions, error: subscriptionError } = await sb
      .from("push_subscriptions")
      .select("id,subscription")
      .eq("user_id", reminder.user_id);

    if (subscriptionError) {
      failed++;
      console.error("Falha ao consultar inscrições push", subscriptionError.message);
      continue;
    }

    if (!subscriptions?.length) {
      withoutSubscription++;
      continue;
    }

    const payload = JSON.stringify({
      title: `Lembrete: ${reminder.titulo}`,
      body: reminder.mensagem || "Seu compromisso está próximo.",
      url: reminder.tarefa_id ? "./tarefas.html" : "./app.html",
      tag: `lembrete-${reminder.id}`
    });

    let delivered = false;
    for (const subscription of subscriptions) {
      try {
        await webpush.sendNotification(subscription.subscription, payload);
        delivered = true;
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number })?.statusCode;
        if (status === 404 || status === 410) {
          await sb.from("push_subscriptions").delete().eq("id", subscription.id);
          expired++;
        } else {
          failed++;
          console.error("Falha no envio push", status || "", String(err));
        }
      }
    }

    if (delivered) {
      const { error: updateError } = await sb
        .from("lembretes")
        .update({ status: "enviado", enviado_em: new Date().toISOString(), erro: null })
        .eq("id", reminder.id)
        .eq("status", "pendente");
      if (updateError) {
        failed++;
        console.error("Push enviado, mas não foi possível atualizar o lembrete", updateError.message);
      }
    }
  }

  const result = {
    encontrados: due?.length || 0,
    enviados: sent,
    falhas: failed,
    sem_inscricao: withoutSubscription,
    inscricoes_expiradas_removidas: expired
  };
  console.log(JSON.stringify(result));
  return json(result);
});
