"use server";

import type { Consulta } from "@/lib/consulta";
import { obterBarbearia } from "@/lib/conta";
import { digitosDoTelefone } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import { enviarTesteNoWhatsApp, whatsappLigado } from "@/lib/whatsapp/servidor";

/** Aviso no WhatsApp da barbearia (0054). Quem isola é o RLS: só a dona. */

export type AvisosNoWhatsApp = {
  /** Vazio = nunca ligou. Só dígitos. */
  telefone: string;
  agendamentos: boolean;
  atualizacoes: boolean;
  ultimo: {
    situacao: "enviando" | "aceita" | "entregue" | "lida" | "falhou";
    erro: string | null;
    em: string;
  } | null;
};

type Resultado = { ok: true } | { ok: false; erro: string };

/** `null` = o BARBOS ainda não tem WhatsApp configurado; a seção não aparece. */
export async function lerAvisosNoWhatsApp(): Promise<Consulta<AvisosNoWhatsApp | null>> {
  if (!whatsappLigado()) return { ok: true, dados: null };
  try {
    const supabase = await criarClienteServidor();
    const [aviso, ultimo] = await Promise.all([
      supabase.from("avisos_whatsapp").select("telefone, agendamentos, atualizacoes").maybeSingle(),
      supabase
        .from("envios_whatsapp")
        .select("situacao, erro, criado_em")
        .order("criado_em", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const error = aviso.error ?? ultimo.error;
    if (error) {
      console.error("[BARBOS] ler avisos do WhatsApp:", error.code ?? "", error.message);
      // Tabela que não existe: o código subiu antes da 0054.
      if (error.code === "PGRST205") return { ok: true, dados: null };
      return { ok: false, erro: "Não consegui ler o aviso no WhatsApp." };
    }
    return {
      ok: true,
      dados: {
        telefone: aviso.data?.telefone ?? "",
        agendamentos: aviso.data?.agendamentos ?? true,
        atualizacoes: aviso.data?.atualizacoes ?? true,
        ultimo: ultimo.data
          ? { situacao: ultimo.data.situacao, erro: ultimo.data.erro, em: ultimo.data.criado_em }
          : null,
      },
    };
  } catch (erro) {
    console.error("[BARBOS] ler avisos do WhatsApp lançou exceção:", erro);
    return { ok: false, erro: "Não consegui falar com o servidor. Tente de novo." };
  }
}

export async function salvarAvisosNoWhatsApp(entrada: {
  telefone: string;
  agendamentos: boolean;
  atualizacoes: boolean;
}): Promise<Resultado> {
  const telefone = digitosDoTelefone(String(entrada.telefone ?? ""));
  if (!/^[1-9]\d{9,10}$/.test(telefone)) {
    return { ok: false, erro: "Informe o WhatsApp com DDD (10 ou 11 dígitos)." };
  }
  try {
    const barbearia = await obterBarbearia();
    if (!barbearia) return { ok: false, erro: "Faça login de novo." };

    const supabase = await criarClienteServidor();
    const { error } = await supabase.from("avisos_whatsapp").upsert({
      barbearia_id: barbearia.id,
      telefone,
      agendamentos: entrada.agendamentos === true,
      atualizacoes: entrada.atualizacoes === true,
    });
    if (error) {
      console.error("[BARBOS] salvar avisos do WhatsApp:", error.code ?? "", error.message);
      return {
        ok: false,
        erro:
          error.code === "42501"
            ? "Só a conta da barbearia muda esse aviso."
            : "Não consegui salvar. Tente de novo.",
      };
    }
    return { ok: true };
  } catch (erro) {
    console.error("[BARBOS] salvar avisos do WhatsApp lançou exceção:", erro);
    return { ok: false, erro: "Não consegui falar com o servidor. Tente de novo." };
  }
}

export async function testarWhatsApp(): Promise<Resultado> {
  try {
    const r = await enviarTesteNoWhatsApp();
    return r.ok ? { ok: true } : r;
  } catch (erro) {
    console.error("[BARBOS] teste do WhatsApp lançou exceção:", erro);
    return { ok: false, erro: "Não consegui mandar o teste. Tente de novo." };
  }
}
