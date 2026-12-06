// Testes simulados (sem Supabase real). Rodar: node --test js/*.test.mjs
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {salvarPreferencias,salvarPreferenciaEmail,criarLembretes} from "./preferencias.js";

// Banco falso de `preferencias` com upsert (merge só das colunas enviadas) + select de volta, e RLS opcional (silenciosa).
function fakeDb({prefs={},rlsBloqueia=false,erro=null,naoGrava=false}={}){
  const rows=new Map(Object.entries(prefs).map(([id,v])=>[id,{...v}]));const calls=[];
  return {rows,calls,from(t){
    if(t==="preferencias"){let pend=null;const q={
      upsert(row,opts){calls.push(["upsert",row,opts]);pend=row;return q},
      select(cols){calls.push(["select",cols]);return q},
      async maybeSingle(){
        if(erro)return{data:null,error:erro};
        if(rlsBloqueia)return{data:null,error:null};                // RLS: 0 linhas afetadas/retornadas, sem erro
        const cur=rows.get(pend.user_id)||{user_id:pend.user_id,notificacoes_email:false,tema:"sistema"};
        const novo=naoGrava?cur:{...cur,...pend};rows.set(pend.user_id,novo);
        const out={};for(const c of calls.find(x=>x[0]==="select")[1].split(","))out[c]=novo[c];return{data:out,error:null}}};return q}
    if(t==="lembretes"){const q={_f:[],delete(){calls.push(["delete"]);return q},eq(k,v){q._f.push([k,v]);return q},
      in(k,v){q._f.push([k,v]);return q},insert(rows){calls.push(["insert",rows]);return Promise.resolve({error:erro})},
      then(res){calls.push(["delete-filtros",q._f]);return res({error:null})}};return q}
    throw new Error("tabela "+t)}};
}

test("ativar e-mail: grava notificacoes_email=true e confirma lendo de volta", async()=>{
  const db=fakeDb({prefs:{u1:{user_id:"u1",notificacoes_email:false,tema:"escuro"}}});
  const r=await salvarPreferenciaEmail(db,"u1",true);assert.equal(r.notificacoes_email,true);
  assert.equal(db.rows.get("u1").notificacoes_email,true);
  assert.deepEqual(db.calls[0][1],{user_id:"u1",notificacoes_email:true});assert.equal(db.calls[0][2].onConflict,"user_id");
});
test("persistência: após 'recarregar a página' (nova leitura do banco) o estado continua ligado", async()=>{
  const db=fakeDb({prefs:{u1:{user_id:"u1",notificacoes_email:false}}});await salvarPreferenciaEmail(db,"u1",true);
  const depois=db.rows.get("u1");assert.equal(depois.notificacoes_email,true);                       // o que boot() lê com select *
  await salvarPreferenciaEmail(db,"u1",false);assert.equal(db.rows.get("u1").notificacoes_email,false); // e desligar também persiste
});
test("não sobrescreve outras preferências (tema etc.) ao salvar o e-mail", async()=>{
  const db=fakeDb({prefs:{u1:{user_id:"u1",notificacoes_email:false,tema:"escuro"}}});await salvarPreferenciaEmail(db,"u1",true);assert.equal(db.rows.get("u1").tema,"escuro");
});
test("cria a linha se não existir (upsert) em vez de falhar em silêncio como o update antigo", async()=>{
  const db=fakeDb();const r=await salvarPreferenciaEmail(db,"novo",true);assert.equal(r.notificacoes_email,true);assert.ok(db.rows.has("novo"));
});
test("erro do Supabase é propagado (não vira 'salvo')", async()=>{
  const db=fakeDb({erro:{message:"permission denied"}});await assert.rejects(()=>salvarPreferenciaEmail(db,"u1",true),/permission denied/);
});
test("RLS silenciosa (0 linhas, sem erro) é detectada como falha", async()=>{
  const db=fakeDb({rlsBloqueia:true});await assert.rejects(()=>salvarPreferenciaEmail(db,"u1",true),/não confirmou/);
});
test("banco que devolve valor diferente do enviado é detectado", async()=>{
  const db=fakeDb({prefs:{u1:{user_id:"u1",notificacoes_email:false}},naoGrava:true});await assert.rejects(()=>salvarPreferenciaEmail(db,"u1",true),/não gravou/);
});
test("sem usuário/sessão: falha clara, sem chamar o banco", async()=>{
  const db=fakeDb();await assert.rejects(()=>salvarPreferenciaEmail(db,null,true),/Sessão inválida/);assert.equal(db.calls.length,0);
});
test("valores não booleanos nunca ativam o e-mail (só true estrito)", async()=>{
  const db=fakeDb();await salvarPreferenciaEmail(db,"u1","true");assert.equal(db.rows.get("u1").notificacoes_email,false);
});
test("formulário de configurações: salva todas as preferências juntas e confere", async()=>{
  const db=fakeDb({prefs:{u1:{user_id:"u1",notificacoes_email:false}}});
  const r=await salvarPreferencias(db,"u1",{tema:"claro",notif_lembretes:true,notificacoes_email:true});assert.equal(r.tema,"claro");assert.equal(db.rows.get("u1").notificacoes_email,true);
});

// ---- lembretes por canal ----
test("e-mail ligado: cria lembrete 'app' E 'email' no mesmo INSERT (atômico), sem status manual", async()=>{
  const db=fakeDb();const quando=new Date("2026-12-07T12:00:00Z");
  const r=await criarLembretes(db,{userId:"u1",alvo:{tarefa_id:"t1"},titulo:"X",quando,emailAtivo:true});
  const ins=db.calls.filter(c=>c[0]==="insert");assert.equal(ins.length,1);assert.deepEqual(ins[0][1].map(x=>x.canal),["app","email"]);
  assert.ok(ins[0][1].every(x=>x.tarefa_id==="t1"&&x.user_id==="u1"&&x.disparar_em===quando.toISOString()&&!("status" in x)));assert.equal(r.error,null);
});
test("e-mail desligado (ou indefinido): cria somente o lembrete 'app'", async()=>{
  for(const v of [false,undefined,"true"]){const db=fakeDb();await criarLembretes(db,{userId:"u1",alvo:{compromisso_id:"c1"},titulo:"X",quando:new Date(),emailAtivo:v});
    assert.deepEqual(db.calls.find(c=>c[0]==="insert")[1].map(x=>x.canal),["app"]);}
});
test("reconfigurar: apaga só pendentes do item, nos canais app/email; compromisso usa compromisso_id", async()=>{
  const db=fakeDb();await criarLembretes(db,{userId:"u1",alvo:{compromisso_id:"c1"},titulo:"X",quando:new Date(),emailAtivo:true});
  const f=db.calls.find(c=>c[0]==="delete-filtros")[1];assert.deepEqual(f,[["compromisso_id","c1"],["status","pendente"],["canal",["app","email"]]]);
});
test("erro ao criar lembrete é devolvido (a tela mostra o erro)", async()=>{
  const db=fakeDb({erro:{message:"rls"}});const r=await criarLembretes(db,{userId:"u1",alvo:{tarefa_id:"t1"},titulo:"X",quando:new Date(),emailAtivo:true});assert.equal(r.error.message,"rls");
});

// ---- integração estática com a UI e com a Edge Function existente ----
const rd=f=>readFileSync(new URL("./"+f,import.meta.url),"utf8");
test("configurações: checkbox #n-email carregado do banco e salvo no payload", ()=>{
  const h=readFileSync(new URL("../configuracoes.html",import.meta.url),"utf8"),j=rd("configuracoes.js");
  assert.ok(/id="n-email"/.test(h));assert.ok(/\$\("#n-email"\)\.checked = p\.notificacoes_email === true/.test(j));assert.ok(/notificacoes_email: \$\("#n-email"\)\.checked/.test(j));
  assert.ok(!/from\("preferencias"\)\.update\(payload\)/.test(j),"não pode voltar ao update sem verificação");
});
test("sino: botão de e-mail atualiza o próprio rótulo (não recria o painel) e o clique fora usa composedPath", ()=>{
  const s=rd("shell.js");assert.ok(/id="notif-toggle-email"/.test(s));assert.ok(/salvarPreferenciaEmail\(sb, state\.user\.id, novo\)/.test(s));
  const h=s.slice(s.indexOf("const bEmail"),s.indexOf('$("#notif-read-all").onclick'));assert.ok(!/pop\.remove\(|innerHTML/.test(h));
  assert.ok(/composedPath\(\)\.includes\(np\)/.test(s));assert.ok(/notificacoes_email: false/.test(s));
});
test("contrato com enviar-lembretes (conferido no Supabase real): canal 'email', status 'pendente', preferência notificacoes_email", ()=>{
  const pr=rd("preferencias.js");assert.ok(/canal: "email"/.test(pr));assert.ok(/notificacoes_email/.test(pr));assert.ok(!/status:/.test(pr.replace(/\.eq\("status", "pendente"\)/,"")));
  assert.ok(!/enviar-lembretes\/|functions\/v1\/enviar-lembretes/.test(rd("shell.js")+pr),"o navegador não chama a função de e-mail");
});
