import { DIAS_SEMANA } from "@/lib/agenda/tipos";

/**
 * Horário fixo (migração 0051): "toda quinta às 18h é do João".
 *
 * Quem decide datas e conflitos é o banco. Aqui ficam os nomes e as frases,
 * num lugar só para o modal, a lista e o aviso dizerem a mesma coisa.
 */

/** De quantas em quantas semanas. O mesmo `check` da tabela. */
export const INTERVALOS_DO_FIXO = [1, 2, 3, 4] as const;

export type IntervaloDoFixo = (typeof INTERVALOS_DO_FIXO)[number];

export function ehIntervaloDoFixo(v: unknown): v is IntervaloDoFixo {
  return INTERVALOS_DO_FIXO.includes(v as IntervaloDoFixo);
}

export const ROTULO_DO_INTERVALO: Record<IntervaloDoFixo, string> = {
  1: "Toda semana",
  2: "A cada 2 semanas",
  3: "A cada 3 semanas",
  4: "A cada 4 semanas",
};

/** O vínculo de um agendamento com a regra vigente dele. */
export type FixoDoAgendamento = {
  id: string;
  intervaloSemanas: IntervaloDoFixo;
  /** AAAA-MM-DD que a regra pediu. Difere de `data` quando o dia foi movido. */
  dataOriginal: string;
};

export type MotivoDoPulo = "folga" | "fechado" | "ocupado" | "excluido";

export type PuloDoFixo = {
  /** AAAA-MM-DD */
  data: string;
  motivo: MotivoDoPulo;
  /** Só na conferência, e só para `ocupado`: quem está no horário. */
  quem?: string | null;
};

/** O que o banco responde antes de salvar. */
export type ConferenciaDoFixo = {
  /** A barbearia atende nesse dia da semana e horário? */
  abre: boolean;
  /** Quantas datas seriam marcadas. */
  datas: number;
  pulos: PuloDoFixo[];
};

/** Uma linha da lista em Configurar agenda. */
export type HorarioFixo = {
  id: string;
  cliente: string;
  barbeiro: string;
  servico: string;
  /** AAAA-MM-DD da primeira data: diz o dia da semana. */
  inicio: string;
  /** HH:MM */
  horario: string;
  intervaloSemanas: IntervaloDoFixo;
  /** AAAA-MM-DD. `null` = nenhuma data marcada. */
  proxima: string | null;
  /** Barbeiro ou serviço desativado: não cria datas novas. */
  pausado: boolean;
  pulos: PuloDoFixo[];
};

/** 0 = domingo. Sem fuso: a data é um dia de calendário. */
function diaDaSemana(data: string): number {
  const [a, m, d] = data.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

/** "Toda quinta-feira" / "Todo sábado" / "Quinta-feira, a cada 2 semanas". */
export function quandoRepete(data: string, intervalo: IntervaloDoFixo): string {
  const numero = diaDaSemana(data);
  const nome = DIAS_SEMANA[numero].nome;
  if (intervalo !== 1) return `${nome}, a cada ${intervalo} semanas`;
  const masculino = numero === 0 || numero === 6;
  return `${masculino ? "Todo" : "Toda"} ${nome.toLowerCase()}`;
}

/** "24/12" */
export function diaEMes(data: string): string {
  return data.slice(5).split("-").reverse().join("/");
}

export function motivoPorExtenso(p: PuloDoFixo): string {
  switch (p.motivo) {
    case "folga":
      return "folga";
    case "fechado":
      return "fora do atendimento";
    case "excluido":
      return "excluído";
    case "ocupado":
      return p.quem ? `ocupado por ${p.quem}` : "ocupado";
  }
}

/** "24/12 e 07/01" — até três, e o resto vira número. */
export function datasDosPulos(pulos: PuloDoFixo[]): string {
  const dias = pulos.map((p) => diaEMes(p.data));
  if (dias.length > 3) return `${dias.slice(0, 3).join(", ")} e mais ${dias.length - 3}`;
  return dias.length > 1
    ? `${dias.slice(0, -1).join(", ")} e ${dias.at(-1)}`
    : (dias[0] ?? "");
}

/** O recado depois de fixar ou alterar. */
export function resumoDoFixo(datas: number, pulos: PuloDoFixo[]): string {
  const marcadas = `${datas} ${datas === 1 ? "data marcada" : "datas marcadas"}`;
  return pulos.length === 0
    ? `${marcadas}.`
    : `${marcadas}. Pulei ${datasDosPulos(pulos)}.`;
}
