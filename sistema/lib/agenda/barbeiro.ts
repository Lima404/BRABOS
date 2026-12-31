import { intervalosDoDia } from "@/lib/agenda/horarios";
import type {
  Agendamento,
  ConfiguracaoAgenda,
  TurnoHorario,
} from "@/lib/agenda/tipos";
import { dataCurta } from "@/lib/formato";

/**
 * O horário de CADA barbeiro (0052).
 *
 * Fica sempre DENTRO do da barbearia: o que ele atende é o cruzamento dos
 * dois. As mesmas regras estão no banco (`cabe_no_horario_do_barbeiro` e
 * `barbeiro_bloqueado`), que é quem recusa de verdade.
 */

/** Sem linha = segue o horário da barbearia. */
export type HorarioDoBarbeiro = Pick<
  ConfiguracaoAgenda,
  "diasAtendimento" | "abre" | "fecha" | "porTurno" | "manha" | "tarde"
> & { barbeiroId: string };

export const TIPOS_DE_BLOQUEIO = ["folga", "ferias", "bloqueio"] as const;
export type TipoDeBloqueio = (typeof TIPOS_DE_BLOQUEIO)[number];

export const NOME_DO_BLOQUEIO: Record<TipoDeBloqueio, string> = {
  folga: "Folga",
  ferias: "Férias",
  bloqueio: "Horário bloqueado",
};

export type BloqueioDoBarbeiro = {
  id: string;
  barbeiroId: string;
  tipo: TipoDeBloqueio;
  /** AAAA-MM-DD, os dois inclusive. */
  inicio: string;
  fim: string;
  /** HH:MM. Nulas = o dia inteiro. */
  horaInicio: string | null;
  horaFim: string | null;
};

/** A configuração que vale para um barbeiro: a da casa cruzada com a dele. */
export function configuracaoDoBarbeiro(
  casa: ConfiguracaoAgenda,
  horario: Omit<HorarioDoBarbeiro, "barbeiroId"> | null | undefined,
): ConfiguracaoAgenda {
  if (!horario) return casa;

  const dele = intervalosDoDia({ ...horario, passoMin: casa.passoMin });
  const faixas: TurnoHorario[] = [];
  for (const a of intervalosDoDia(casa)) {
    for (const b of dele) {
      const abre = a.abre > b.abre ? a.abre : b.abre;
      const fecha = a.fecha < b.fecha ? a.fecha : b.fecha;
      if (abre < fecha) faixas.push({ abre, fecha });
    }
  }

  return {
    ...casa,
    diasAtendimento: casa.diasAtendimento.filter((d) =>
      horario.diasAtendimento.includes(d),
    ),
    abre: faixas[0]?.abre ?? casa.abre,
    fecha: faixas.at(-1)?.fecha ?? casa.fecha,
    faixas,
  };
}

export function bloqueiosDoDia(
  bloqueios: BloqueioDoBarbeiro[],
  barbeiroId: string | null,
  data: string,
): BloqueioDoBarbeiro[] {
  return bloqueios.filter(
    (b) => b.barbeiroId === barbeiroId && b.inicio <= data && data <= b.fim,
  );
}

function emMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/**
 * O bloqueio como um agendamento de mentira, para a faixa do dia e a lista
 * de horários livres tratarem os dois do mesmo jeito. Mesmo truque de
 * `ocupadoComoAgendamento`. Não vai ao servidor.
 */
export function bloqueioComoAgendamento(
  b: BloqueioDoBarbeiro,
  data: string,
): Agendamento {
  const horario = b.horaInicio ?? "00:00";
  const duracaoMin = b.horaFim ? emMinutos(b.horaFim) - emMinutos(horario) : 24 * 60;
  return {
    id: `bloqueio-${b.id}`,
    clienteNome: NOME_DO_BLOQUEIO[b.tipo],
    barbeiroId: b.barbeiroId,
    servico: { id: "bloqueio", nome: "Sem atendimento", cor: "grafite", duracaoMin },
    data,
    horario,
    estado: "agendado",
    precoCentavos: 0,
    duracaoMin,
  };
}

/** "Folga o dia todo" / "Horário bloqueado das 14:00 às 15:00". */
export function bloqueioPorExtenso(b: BloqueioDoBarbeiro): string {
  const nome = NOME_DO_BLOQUEIO[b.tipo];
  if (b.horaInicio) return `${nome} das ${b.horaInicio} às ${b.horaFim}`;
  // Férias já são de dias inteiros.
  return b.tipo === "ferias" ? nome : `${nome} o dia todo`;
}

/** "12/01/2027" ou "12/01/2027 a 20/01/2027". */
export function periodoDoBloqueio(b: Pick<BloqueioDoBarbeiro, "inicio" | "fim">): string {
  return b.inicio === b.fim
    ? dataCurta(b.inicio)
    : `${dataCurta(b.inicio)} a ${dataCurta(b.fim)}`;
}

/** Os dias em que o barbeiro não atende o dia INTEIRO, para o calendário. */
export function diasBloqueados(
  bloqueios: BloqueioDoBarbeiro[],
  barbeiroId: string | null,
): Set<string> {
  const dias = new Set<string>();
  for (const b of bloqueios) {
    if (b.barbeiroId !== barbeiroId || b.horaInicio) continue;
    const d = new Date(`${b.inicio}T12:00:00Z`);
    for (; d.toISOString().slice(0, 10) <= b.fim; d.setUTCDate(d.getUTCDate() + 1)) {
      dias.add(d.toISOString().slice(0, 10));
    }
  }
  return dias;
}
