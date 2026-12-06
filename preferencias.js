// Preferências do usuário gravadas de forma verificável (cliente Supabase injetado → testável em Node).
// Problema corrigido: .update() sem checagem não falha quando nenhuma linha é afetada (RLS/linha ausente),
// então a tela dizia "salvo" sem ter salvo. Aqui: upsert + leitura de volta + comparação dos valores.
export async function salvarPreferencias(sb, userId, campos){
  if(!userId) throw new Error("Sessão inválida: faça login novamente.");
  const {data, error} = await sb.from("preferencias")
    .upsert({user_id: userId, ...campos}, {onConflict: "user_id"})   // atualiza só as colunas enviadas
    .select(Object.keys(campos).join(","))
    .maybeSingle();
  if(error) throw new Error(error.message);
  if(!data) throw new Error("O banco não confirmou o salvamento da preferência.");
  for(const [k, v] of Object.entries(campos)){
    if(data[k] !== v) throw new Error(`O banco não gravou "${k}" corretamente.`);
  }
  return data;
}

export const salvarPreferenciaEmail = (sb, userId, ativo) =>
  salvarPreferencias(sb, userId, {notificacoes_email: ativo === true});

// Cria o lembrete de um item. Sempre cria o do app (canal 'app': aviso no site + push).
// Se o usuário ativou e-mail, cria JUNTO (mesmo INSERT, atômico) o lembrete 'email', que a Edge Function
// enviar-lembretes envia. A função continua cancelando o e-mail se a preferência estiver desligada.
export async function criarLembretes(sb, {userId, alvo, titulo, quando, emailAtivo}){
  const col = alvo.tarefa_id ? "tarefa_id" : "compromisso_id";
  const id = alvo.tarefa_id || alvo.compromisso_id;
  // Substitui lembretes pendentes anteriores DESTE item (só os dois canais do app); enviados/cancelados ficam como histórico.
  const del = await sb.from("lembretes").delete().eq(col, id).eq("status", "pendente").in("canal", ["app", "email"]);
  if(del?.error) return {error: del.error};
  const base = {user_id: userId, [col]: id, titulo, disparar_em: quando.toISOString()};
  const rows = [{...base, canal: "app"}];
  if(emailAtivo === true) rows.push({...base, canal: "email"});
  const ins = await sb.from("lembretes").insert(rows);
  return {error: ins?.error || null, canais: rows.map(r => r.canal)};
}
