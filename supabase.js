import {SUPABASE_URL,SUPABASE_KEY} from "./config.js";
// Biblioteca carregada de CDN com versão fixa; se o primeiro falhar, tenta o reserva.
const CDNS=["https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm","https://esm.sh/@supabase/supabase-js@2.45.4"];
let lib=null;
for(const u of CDNS){try{lib=await import(u);break}catch(e){console.warn("CDN indisponível:",u)}}
if(!lib)throw new Error("Não foi possível carregar a biblioteca do Supabase (verifique a conexão).");
export const sb=lib.createClient(SUPABASE_URL,SUPABASE_KEY);
