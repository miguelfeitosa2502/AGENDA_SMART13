import { sb } from "./supabase.js";
import * as cfg from "./config.js";
const VAPID_PUBLIC_KEY = cfg.VAPID_PUBLIC_KEY; // undefined se config.js estiver desatualizado: tratado na função abaixo

function decodeKey(value) {
  const pad = "=".repeat((4 - value.length % 4) % 4);
  const raw = atob((value + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}

export async function ativarNotificacoesPush(user) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    throw new Error("Este navegador não oferece suporte a notificações push.");
  }
  if (!VAPID_PUBLIC_KEY || VAPID_PUBLIC_KEY.includes("COLOQUE_")) {
    throw new Error("Falta configurar a chave pública VAPID no arquivo js/config.js.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Permissão de notificação não concedida.");
  const registration = await navigator.serviceWorker.register(new URL("../sw.js", import.meta.url), { scope: "./" });
  await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(VAPID_PUBLIC_KEY) });
  const json = subscription.toJSON();
  const { error } = await sb.from("push_subscriptions").upsert({
    user_id: user.id, endpoint: json.endpoint, subscription: json,
    updated_at: new Date().toISOString()
  }, { onConflict: "endpoint" });
  if (error) throw new Error("Não foi possível salvar a inscrição: " + error.message);
  return true;
}

export async function desativarNotificacoesPush() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  const endpoint = sub.endpoint;
  await sub.unsubscribe();
  const { error } = await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) console.warn("Inscrição removida do navegador, mas não do banco:", error.message);
}
