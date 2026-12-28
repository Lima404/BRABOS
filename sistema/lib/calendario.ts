/**
 * Contas de calendário sobre texto (AAAA-MM-DD, AAAA-MM e AAAA-Www).
 *
 * Tudo em UTC de propósito: aqui a data é um quadradinho da folhinha, não um
 * instante. Em horário local, a virada do horário de verão comeria um dia.
 */

function paraUTC(iso: string): Date {
  const [a, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d));
}

function deUTC(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function somarDias(iso: string, dias: number): string {
  const d = paraUTC(iso);
  d.setUTCDate(d.getUTCDate() + dias);
  return deUTC(d);
}

/** Mesmo dia em outro mês; 31 vira o último dia quando o mês é mais curto. */
export function somarMeses(iso: string, meses: number): string {
  const [a, m, d] = iso.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m + meses, 0)).getUTCDate();
  return deUTC(new Date(Date.UTC(a, m - 1 + meses, Math.min(d, ultimo))));
}

/**
 * Os dias da folha de um mês (AAAA-MM), em semanas inteiras, com as pontas
 * dos vizinhos. Só as semanas que têm algum dia do mês: uma linha a mais, no
 * celular, empurra a folha para dentro de uma rolagem à toa.
 */
export function diasDaFolha(mes: string, primeiroDia: 0 | 1): string[] {
  const um = `${mes}-01`;
  const recuo = (paraUTC(um).getUTCDay() - primeiroDia + 7) % 7;
  const total = Number(somarDias(somarMeses(um, 1), -1).slice(8));
  return Array.from({ length: Math.ceil((recuo + total) / 7) * 7 }, (_, i) =>
    somarDias(um, i - recuo),
  );
}

/** A semana ISO (AAAA-Www, de segunda a domingo) em que o dia cai. */
export function semanaDoDia(iso: string): string {
  // Quem decide o ano da semana é a quinta-feira dela.
  const diaISO = paraUTC(iso).getUTCDay() || 7;
  const quinta = somarDias(iso, 4 - diaISO);
  const ano = quinta.slice(0, 4);
  const dias =
    (paraUTC(quinta).getTime() - paraUTC(`${ano}-01-01`).getTime()) / 86_400_000;
  return `${ano}-W${String(Math.floor(dias / 7) + 1).padStart(2, "0")}`;
}

/** `AAAA-Www` no intervalo [segunda, segunda seguinte). */
export function intervaloDaSemana(
  semana: string,
): { inicio: string; fim: string } | null {
  const bate = /^(\d{4})-W(\d{2})$/.exec(semana);
  if (!bate) return null;
  const num = Number(bate[2]);
  if (num < 1 || num > 53) return null;

  // Segunda da semana 1 ISO: a semana que contém 4 de janeiro.
  const jan4 = `${bate[1]}-01-04`;
  const diaISO = paraUTC(jan4).getUTCDay() || 7;
  const inicio = somarDias(jan4, 1 - diaISO + (num - 1) * 7);
  return { inicio, fim: somarDias(inicio, 7) };
}

/** Põe as barras enquanto a pessoa digita: "2812" vira "28/12". */
export function mascaraDeData(texto: string): string {
  const n = texto.replace(/\D/g, "").slice(0, 8);
  return [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join("/");
}

/** "28/12/2026" em AAAA-MM-DD. `null` se incompleta ou se o dia não existe. */
export function dataDeTexto(texto: string): string | null {
  const bate = /^(\d{2})\/(\d{2})\/((?:19|20)\d{2})$/.exec(texto);
  if (!bate) return null;
  const iso = `${bate[3]}-${bate[2]}-${bate[1]}`;
  const d = paraUTC(iso);
  // 31/02 "existe" para o Date, que anda para março. A volta denuncia.
  return Number.isNaN(d.getTime()) || deUTC(d) !== iso ? null : iso;
}
