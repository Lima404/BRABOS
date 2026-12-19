/**
 * Registro manual do dia — regras puras, compartilhadas pela tela e pela
 * ação de servidor.
 *
 * A barbearia que não usa agenda fecha o dia contando: "o GABRIEL fez 5
 * cabelos, a DAIANNE fez 3, saíram 12 energéticos". Isso vira contagem na
 * `registros_servico_manual` e venda de verdade em `vendas` (migração
 * 0040).
 *
 * O CONTADOR SOMA; O BANCO CORRIGE. Na tela, "+3" quer dizer mais 3 sobre o
 * que já foi lançado no dia, e lançar zera o contador (pedido do Gabriel,
 * 19/12/2026). Para o banco vai sempre o TOTAL do dia (lançado + contador),
 * porque a `registrar_dia_manual` substitui. Contador negativo tira do dia:
 * é assim que se corrige um lançamento errado.
 */

/** Teto por linha. O mesmo CHECK existe no banco. */
export const QUANTIDADE_MAXIMA = 999;

/** Onde o contador fica no navegador (`contador-salvo.ts`). Também em `/cookies`. */
export const CHAVE_DO_CONTADOR = "barbos-registro-manual";

/** Quantidades por id: o que já foi lançado num dia, ou o que está no contador. */
export type QuantidadesDoDia = {
  servicos: Record<string, number>;
  produtos: Record<string, number>;
};

export const DIA_SEM_LANCAMENTO: QuantidadesDoDia = {
  servicos: {},
  produtos: {},
};

/** Uma linha do catálogo — serviço ou produto — pronta para a tabela. */
export type ItemDoRegistro = {
  id: string;
  nome: string;
  /** Segunda linha da célula: tipo do produto, duração do serviço. */
  detalhe: string | null;
  precoCentavos: number;
  /** O que há na prateleira hoje. `null` em serviço, que não tem estoque. */
  unidades: number | null;
};

export type LinhaLancada = { id: string; quantidade: number };

/**
 * O que o usuário digitou vira número. Vazio é zero. O sinal de menos vale:
 * é o contador abaixo de zero, que tira do que já foi lançado.
 */
export function quantidadeDigitada(bruto: string): number {
  const digitos = bruto.replace(/\D/g, "").slice(0, 3);
  if (digitos === "") return 0;
  const n = Math.min(Number(digitos), QUANTIDADE_MAXIMA);
  return bruto.trim().startsWith("-") ? -n : n;
}

/** Até onde o contador vai: o dia não fica negativo nem passa do teto. */
export function limitesDoContador(lancado: number): {
  minimo: number;
  maximo: number;
} {
  return { minimo: 0 - lancado, maximo: QUANTIDADE_MAXIMA - lancado };
}

/** O contador do item, dentro dos limites. */
export function noContador(
  id: string,
  contador: Record<string, number>,
  jaLancado: Record<string, number>,
): number {
  const { minimo, maximo } = limitesDoContador(jaLancado[id] ?? 0);
  return Math.min(Math.max(contador[id] ?? 0, minimo), maximo);
}

/**
 * O que vai para o banco: só o item que o contador mexeu, com o TOTAL do
 * dia. Item de fora da lista o banco não toca — e assim um serviço lançado
 * de manhã não é reprecificado pelo lançamento da tarde.
 */
export function linhasParaSalvar(
  itens: ItemDoRegistro[],
  contador: Record<string, number>,
  jaLancado: Record<string, number>,
): LinhaLancada[] {
  return itens.flatMap((item) => {
    const n = noContador(item.id, contador, jaLancado);
    return n === 0
      ? []
      : [{ id: item.id, quantidade: (jaLancado[item.id] ?? 0) + n }];
  });
}

/** Quanto o contador soma, em unidades e em centavos. */
export function totalDoContador(
  itens: ItemDoRegistro[],
  contador: Record<string, number>,
  jaLancado: Record<string, number>,
): { quantidade: number; centavos: number } {
  let quantidade = 0;
  let centavos = 0;
  for (const item of itens) {
    const n = noContador(item.id, contador, jaLancado);
    quantidade += n;
    centavos += item.precoCentavos * n;
  }
  return { quantidade, centavos };
}

/**
 * O lançado que a tela mostrava ainda vale para as linhas que vão subir?
 *
 * Diferente = outro aparelho lançou no meio, ou o próprio lançamento entrou
 * e a resposta se perdeu na rede. Somar por cima contaria duas vezes.
 */
export function lancadoMudou(
  linhas: LinhaLancada[],
  naTela: Record<string, number>,
  agora: Record<string, number>,
): boolean {
  return linhas.some((l) => (naTela[l.id] ?? 0) !== (agora[l.id] ?? 0));
}

export type FaltaNaPrateleira = {
  nome: string;
  pedido: number;
  disponivel: number;
};

/**
 * Produtos lançados além do que há na prateleira.
 *
 * Aviso adiantado, NÃO barreira: quem recusa é a `registrar_dia_manual`,
 * que lê o estoque dentro da mesma transação em que baixa. O número desta
 * tela pode estar velho — o QR da loja vende sozinho enquanto o modal está
 * aberto.
 *
 * Só o contador conta: o que já foi lançado no dia já saiu da prateleira.
 */
export function faltaNaPrateleira(
  produtos: ItemDoRegistro[],
  contador: Record<string, number>,
  jaLancado: Record<string, number>,
): FaltaNaPrateleira[] {
  return produtos.flatMap((p) => {
    const pedido = noContador(p.id, contador, jaLancado);
    return p.unidades !== null && pedido > p.unidades
      ? [{ nome: p.nome, pedido, disponivel: p.unidades }]
      : [];
  });
}
