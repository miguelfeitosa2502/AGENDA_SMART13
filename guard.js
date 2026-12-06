/* Rede de segurança (script clássico): se o app não iniciar, mostra uma mensagem em vez de tela branca. */
(function(){
  var shown=false;
  function isApp(){return !!document.getElementById("side")}
  function ready(){return document.documentElement.getAttribute("data-ready")==="1"}
  function show(detail){
    if(shown||ready()||window.__redirecting||!isApp())return; shown=true;
    var d=document.createElement("div"); d.setAttribute("role","alert");
    d.style.cssText="position:fixed;inset:0;z-index:99999;display:grid;place-items:center;padding:24px;background:#FDFDF5;color:#1B2440;font:16px/1.5 system-ui,sans-serif;text-align:center";
    d.innerHTML='<div style="max-width:440px"><h2 style="margin:0 0 8px">Não foi possível carregar o Agenda Smart</h2><p style="margin:0 0 16px;color:#586284">Costuma ser um arquivo antigo no cache do navegador ou uma falha de conexão. Seus dados estão seguros.</p><button type="button" style="padding:.7rem 1.4rem;border:0;border-radius:12px;background:#3D568F;color:#fff;font:inherit;font-weight:600;cursor:pointer">Recarregar</button><p style="margin:16px 0 0;font-size:12px;color:#8a93ad;word-break:break-word"></p></div>';
    d.querySelector("p:last-child").textContent=String(detail||"").slice(0,200);
    d.querySelector("button").onclick=function(){location.reload()};
    (document.body||document.documentElement).appendChild(d);
    var iv=setInterval(function(){if(ready()){d.remove();clearInterval(iv)}},500);
  }
  addEventListener("error",function(e){if(e.target&&e.target!==window&&e.target.tagName!=="SCRIPT")return;setTimeout(function(){show(e.message||"erro ao carregar script")},0)},true);
  addEventListener("unhandledrejection",function(e){setTimeout(function(){show(e.reason&&e.reason.message)},0)});
  setTimeout(function(){show("tempo esgotado ao iniciar")},10000);
})();
