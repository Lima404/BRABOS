"use server";

import { revalidatePath } from "next/cache";

import {
  TIPOS_DE_BLOQUEIO,
  type BloqueioDoBarbeiro,
  type HorarioDoBarbeiro,
} from "@/lib/agenda/barbeiro";
import { hojeNaBarbearia } from "@/lib/formato";
import { criarClienteServidor } from "@/lib/supabase/servidor";
import type { Resultado } from "@/app/(sistema)/agenda/acoes";

/**
 * Horário, folga e bloqueio de um barbeiro (0052). Quem chama é o próprio
 * barbeiro ou a dona da casa. O id vem do navegador, e quem confere se ele
 * está ao alcance desta sessão é o RLS (`horario_ao_alcance`).
 */

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

async function comBanco(
  operacao: string,
  corpo: (supabase: Cliente, barbearia: string) => Promise<Resultado>,
): Promise<Resultado> {
  try {
    const supabase = await criarClienteServidor();
    const { data, error } = await supabase.rpc("barbearia_da_sessao");
    if (error) return falha(operacao, error);
    if (!data) return { ok: false, erro: "Sessão expirada. Entre de novo." };
    const resultado = await corpo(supabase, data as string);
    if (resultado.ok) revalidatePath("/agenda");
    return resultado;
  } catch (erro) {
    console.error(`[BARBOS] ${operacao} lançou:`, erro);
    return {
      ok: false,
      erro: "Não consegui falar com o servidor. Tente de novo em alguns segundos.",
    };
  }
}

function falha(
  operacao: string,
  erro: { code?: string; message: string },
): Resultado {
  console.error(`[BARBOS] ${operacao}:`, erro.code ?? "", erro.message);
  if (erro.code === "PGRST202" || erro.code === "PGRST205") {
    return {
      ok: false,
      erro: "O horário por barbeiro ainda não está ligado no banco. Rode a migração 0052.",
    };
  }
  if (erro.code === "42501") {
    return { ok: false, erro: "Você não pode mudar o horário desse barbeiro." };
  }
  return { ok: false, erro: "Não consegui salvar. Tente de novo." };
}

/** A agenda abriu: as datas de horário fixo que estavam puladas voltam. */
async function refazerFixos(supabase: Cliente) {
  const { error } = await supabase.rpc("refazer_horarios_fixos");
  if (error) console.error("[BARBOS] refazer horarios fixos:", error.message);
}

/** `null` = voltar a seguir o horário da barbearia. */
export async function salvarHorarioDoBarbeiro(
  barbeiroId: string,
  h: Omit<HorarioDoBarbeiro, "barbeiroId"> | null,
): Promise<Resultado> {
  if (!barbeiroId) return { ok: false, erro: "Barbeiro não informado." };

  if (h) {
    if (
      h.diasAtendimento.length === 0 ||
      h.diasAtendimento.some((d) => !Number.isInteger(d) || d < 0 || d > 6)
    ) {
      return { ok: false, erro: "Escolha pelo menos um dia de atendimento." };
    }
    const pares = h.porTurno ? [h.manha, h.tarde] : [{ abre: h.abre, fecha: h.fecha }];
    if (pares.some((p) => !HORA.test(p.abre) || !HORA.test(p.fecha))) {
      return { ok: false, erro: "Informe o horário no formato 00:00." };
    }
    if (pares.some((p) => p.fecha <= p.abre)) {
      return { ok: false, erro: "O fim precisa ser depois do começo." };
    }
    if (h.porTurno && h.manha.fecha > h.tarde.abre) {
      return { ok: false, erro: "A manhã precisa terminar antes de a tarde começar." };
    }
  }

  return comBanco("salvar horario do barbeiro", async (supabase, barbearia) => {
    const { error } = h
      ? await supabase.from("horarios_barbeiro").upsert({
          barbeiro_id: barbeiroId,
          barbearia_id: barbearia,
          dias_atendimento: [...new Set(h.diasAtendimento)].sort((a, b) => a - b),
          abre: h.porTurno ? h.manha.abre : h.abre,
          fecha: h.porTurno ? h.tarde.fecha : h.fecha,
          por_turno: h.porTurno,
          manha_abre: h.porTurno ? h.manha.abre : null,
          manha_fecha: h.porTurno ? h.manha.fecha : null,
          tarde_abre: h.porTurno ? h.tarde.abre : null,
          tarde_fecha: h.porTurno ? h.tarde.fecha : null,
        })
      : await supabase.from("horarios_barbeiro").delete().eq("barbeiro_id", barbeiroId);
    if (error) return falha("salvar horario do barbeiro", error);
    await refazerFixos(supabase);
    return { ok: true };
  });
}

/** Não cancela ninguém: o `aviso` conta quem já está marcado no período. */
export async function criarBloqueio(
  b: Omit<BloqueioDoBarbeiro, "id">,
): Promise<Resultado> {
  if (!b.barbeiroId || !TIPOS_DE_BLOQUEIO.includes(b.tipo)) {
    return { ok: false, erro: "Escolha folga, férias ou horário bloqueado." };
  }
  if (!DATA.test(b.inicio) || !DATA.test(b.fim)) {
    return { ok: false, erro: "Informe a data." };
  }
  if (b.fim < b.inicio) {
    return { ok: false, erro: "O último dia precisa ser igual ou depois do primeiro." };
  }
  if (b.fim < hojeNaBarbearia()) return { ok: false, erro: "Esse dia já passou." };
  if ((Date.parse(b.fim) - Date.parse(b.inicio)) / 864e5 > 366) {
    return { ok: false, erro: "O período pode ter no máximo um ano." };
  }
  const comHora = b.horaInicio !== null || b.horaFim !== null;
  if (comHora) {
    if (!HORA.test(b.horaInicio ?? "") || !HORA.test(b.horaFim ?? "")) {
      return { ok: false, erro: "Informe das que horas até que horas." };
    }
    if (b.horaFim! <= b.horaInicio!) {
      return { ok: false, erro: "O fim precisa ser depois do começo." };
    }
  }

  return comBanco("criar bloqueio", async (supabase, barbearia) => {
    const { error } = await supabase.from("bloqueios_barbeiro").insert({
      barbearia_id: barbearia,
      barbeiro_id: b.barbeiroId,
      tipo: b.tipo,
      inicio: b.inicio,
      fim: b.fim,
      hora_inicio: b.horaInicio,
      hora_fim: b.horaFim,
    });
    if (error) return falha("criar bloqueio", error);

    const { data: marcados } = await supabase
      .from("agendamentos")
      .select("horario, duracao_min")
      .eq("barbeiro_id", b.barbeiroId)
      .gte("data", b.inicio)
      .lte("data", b.fim)
      .in("estado", ["agendado", "confirmado", "atendendo"]);
    const minutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    const n = (marcados ?? []).filter(
      (a) =>
        !comHora ||
        (minutos(a.horario) < minutos(b.horaFim!) &&
          minutos(a.horario) + (a.duracao_min ?? 0) > minutos(b.horaInicio!)),
    ).length;
    return n === 0
      ? { ok: true }
      : {
          ok: true,
          aviso:
            n === 1
              ? "Tem 1 cliente já marcado nesse período. Ele continua na agenda: avise ou remarque."
              : `Tem ${n} clientes já marcados nesse período. Eles continuam na agenda: avise ou remarque.`,
        };
  });
}

export async function excluirBloqueio(id: string): Promise<Resultado> {
  if (!id) return { ok: false, erro: "Bloqueio não informado." };
  return comBanco("excluir bloqueio", async (supabase) => {
    const { error } = await supabase.from("bloqueios_barbeiro").delete().eq("id", id);
    if (error) return falha("excluir bloqueio", error);
    await refazerFixos(supabase);
    return { ok: true };
  });
}
