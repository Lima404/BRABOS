import { CHAVE_DO_BARBEIRO } from "@/lib/agenda/barbeiro-salvo";

/**
 * O que a pessoa deixou o BARBOS guardar no navegador dela.
 *
 * Só existe categoria para o que o sistema DE FATO grava. Não há cookie de
 * medição nem de anúncio, então não há caixa para eles: pedir permissão para
 * o que não existe é pedir um cheque em branco. Entrou uma ferramenta nova,
 * entra a categoria aqui, a linha em `/cookies`, e a `VERSAO_DA_ESCOLHA` sobe — quem já
 * tinha escolhido é perguntado de novo.
 *
 * O necessário (sessão, recuperação de senha, esta escolha) não passa por
 * aqui: sem ele não há sistema.
 *
 * A escolha mora num cookie, e não no banco: a maioria de quem vê o aviso (o
 * cliente que abre o link de agendamento) não tem conta.
 */
export const COOKIE_DA_ESCOLHA = "barbos-cookies";
export const VERSAO_DA_ESCOLHA = "1";

/** Seis meses. Depois disso a pergunta volta. */
export const DIAS_DA_ESCOLHA = 180;

/** A chave que o `next-themes` usa (o padrão dele). */
export const CHAVE_DO_TEMA = "theme";

export const CATEGORIAS = [
  {
    id: "aparencia",
    titulo: "Aparência",
    descricao: "Lembra se você usa o tema claro ou o escuro.",
    chaves: [CHAVE_DO_TEMA],
  },
  {
    id: "agenda",
    titulo: "Agenda",
    descricao: "Lembra qual barbeiro você deixou aberto na agenda.",
    chaves: [CHAVE_DO_BARBEIRO],
  },
] as const;

export type Categoria = (typeof CATEGORIAS)[number]["id"];

export const TODAS: readonly Categoria[] = CATEGORIAS.map((c) => c.id);
