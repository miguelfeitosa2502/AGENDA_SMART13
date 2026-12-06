import {sb} from "./supabase.js";
import {boot,state,$,toast,applyTheme,log} from "./shell.js";
import {salvarPreferencias} from "./preferencias.js";

const user = await boot();
if(!user) throw new Error("sem sessão");

const p = state.prefs;
$("#cfg-tema").value = p.tema || "sistema";
$("#cfg-fdw").value = String(p.primeiro_dia_semana ?? 0);
if(![...$("#cfg-tz").options].some(o => o.value === p.fuso_horario)){
  const opt = new Option(p.fuso_horario, p.fuso_horario);
  $("#cfg-tz").add(opt);
}
$("#cfg-tz").value = p.fuso_horario || "America/Sao_Paulo";
$("#n-lemb").checked = p.notif_lembretes !== false;
$("#n-atr").checked = p.notif_atrasadas !== false;
$("#n-conf").checked = p.notif_conflitos !== false;
$("#n-venc").checked = p.notif_vencimentos !== false;
$("#n-res").checked = p.notif_resumo_diario !== false;
$("#n-email").checked = p.notificacoes_email === true;
$("#n-hora").value = p.notif_resumo_hora || "08:00";

$("#cfg-tema").onchange = e => applyTheme(e.target.value);

$("#form-cfg").onsubmit = async e => {
  e.preventDefault();
  const payload = {
    tema: $("#cfg-tema").value,
    primeiro_dia_semana: Number($("#cfg-fdw").value),
    fuso_horario: $("#cfg-tz").value,
    notif_lembretes: $("#n-lemb").checked,
    notif_atrasadas: $("#n-atr").checked,
    notif_conflitos: $("#n-conf").checked,
    notif_vencimentos: $("#n-venc").checked,
    notif_resumo_diario: $("#n-res").checked,
    notif_resumo_hora: $("#n-hora").value || "08:00",
    notificacoes_email: $("#n-email").checked
  };

  // Grava e confere no banco (upsert + leitura de volta); só mostra "salvo" se o Supabase confirmou.
  try{ await salvarPreferencias(sb, user.id, payload); }
  catch(err){ return toast("Erro ao salvar: " + err.message, 1); }

  Object.assign(state.prefs, payload);
  applyTheme(payload.tema);
  await log(user, "atualizar", "preferencias", user.id, "Atualizou configurações do sistema");
  toast("Configurações salvas com sucesso!");
};
