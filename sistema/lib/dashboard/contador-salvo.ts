"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import {
  CHAVE_DO_CONTADOR,
  DIA_SEM_LANCAMENTO,
  QUANTIDADE_MAXIMA,
  type QuantidadesDoDia,
} from "@/lib/dashboard/registro-manual";

/**
 * O contador do Registro manual, guardado no navegador.
 *
 * O barbeiro vai contando ao longo do dia e lança no fim: fechar o modal,
 * mudar de tela ou recarregar não pode zerar o que ele contou. Só sai daqui
 * quando vai para o dashboard.
 *
 * Fica no aparelho, não no banco: a contagem de um celular não aparece no
 * outro até ser lançada. São só números por serviço e produto, sem cliente.
 * Está em `/cookies` como necessário — é o recurso que a pessoa pediu.
 *
 * Uma contagem por DIA e BARBEIRO, e uma gaveta por CONTA: no mesmo aparelho
 * pode entrar outra barbearia.
 */

const BALCAO = "balcao";
const CHAVE_DA_CONTAGEM = /^(\d{4}-\d{2}-\d{2})\|([0-9a-f-]{36}|balcao)$/i;

type Contagens = Record<string, QuantidadesDoDia>;

export type ContagemPendente = { dia: string; barbeiroId: string | null };

/**
 * Só para o navegador que recusa gravar: vale até fechar a aba. Gravou no
 * navegador, sai daqui — uma cópia velha ressuscitaria a contagem que outra
 * aba já lançou.
 */
const naMemoria = new Map<string, string>();
const ouvintes = new Set<() => void>();

function gaveta(contaId: string | null): string {
  return `${CHAVE_DO_CONTADOR}-${contaId ?? "sem-conta"}`;
}

function cru(nome: string): string | null {
  const daMemoria = naMemoria.get(nome);
  if (daMemoria !== undefined) return daMemoria;
  try {
    return localStorage.getItem(nome);
  } catch {
    return null;
  }
}

function gravar(nome: string, contagens: Contagens): void {
  const vazio = Object.keys(contagens).length === 0;
  const texto = JSON.stringify(contagens);
  try {
    if (vazio) localStorage.removeItem(nome);
    else localStorage.setItem(nome, texto);
    naMemoria.delete(nome);
  } catch {
    naMemoria.set(nome, texto);
  }
  ouvintes.forEach((avisar) => avisar());
}

/** Só passa inteiro diferente de zero: o resto é lixo ou não é contagem. */
function numeros(bruto: unknown): Record<string, number> {
  const limpo: Record<string, number> = {};
  if (!bruto || typeof bruto !== "object") return limpo;
  for (const [id, n] of Object.entries(bruto)) {
    if (Number.isInteger(n) && n !== 0 && Math.abs(n) <= QUANTIDADE_MAXIMA) {
      limpo[id] = n;
    }
  }
  return limpo;
}

function lerContagens(texto: string | null): Contagens {
  if (!texto) return {};
  try {
    const bruto = JSON.parse(texto) as Record<string, Partial<QuantidadesDoDia>>;
    const limpo: Contagens = {};
    for (const [chave, valor] of Object.entries(bruto ?? {})) {
      if (!CHAVE_DA_CONTAGEM.test(chave)) continue;
      const contagem = {
        servicos: numeros(valor?.servicos),
        produtos: numeros(valor?.produtos),
      };
      if (temAlgo(contagem)) limpo[chave] = contagem;
    }
    return limpo;
  } catch {
    return {};
  }
}

function temAlgo(c: QuantidadesDoDia): boolean {
  return Object.keys(c.servicos).length + Object.keys(c.produtos).length > 0;
}

function chaveDe(dia: string, barbeiroId: string | null): string {
  return `${dia}|${barbeiroId ?? BALCAO}`;
}

function ouvir(avisar: () => void): () => void {
  ouvintes.add(avisar);
  // Outra aba do mesmo navegador contando junto.
  window.addEventListener("storage", avisar);
  return () => {
    ouvintes.delete(avisar);
    window.removeEventListener("storage", avisar);
  };
}

export function useContadorSalvo(contaId: string | null) {
  const nome = gaveta(contaId);
  const texto = useSyncExternalStore(
    ouvir,
    () => cru(nome),
    () => null,
  );
  const contagens = useMemo(() => lerContagens(texto), [texto]);

  const contagemDe = useCallback(
    (dia: string, barbeiroId: string | null): QuantidadesDoDia =>
      contagens[chaveDe(dia, barbeiroId)] ?? DIA_SEM_LANCAMENTO,
    [contagens],
  );

  /** O que foi contado e ainda não foi lançado, do dia mais novo ao mais velho. */
  const pendentes = useMemo<ContagemPendente[]>(
    () =>
      Object.keys(contagens)
        .sort()
        .reverse()
        .map((chave) => {
          const [dia, quem] = chave.split("|");
          return { dia, barbeiroId: quem === BALCAO ? null : quem };
        }),
    [contagens],
  );

  // As duas escritas leem de novo o que está gravado: dois toques seguidos,
  // ou outra aba, não podem apagar a contagem um do outro.
  const contar = useCallback(
    (
      dia: string,
      barbeiroId: string | null,
      grupo: keyof QuantidadesDoDia,
      id: string,
      quantidade: number,
    ) => {
      const atuais = lerContagens(cru(nome));
      const chave = chaveDe(dia, barbeiroId);
      const contagem = atuais[chave] ?? DIA_SEM_LANCAMENTO;
      const nova = {
        ...contagem,
        [grupo]: numeros({ ...contagem[grupo], [id]: quantidade }),
      };
      if (temAlgo(nova)) atuais[chave] = nova;
      else delete atuais[chave];
      gravar(nome, atuais);
    },
    [nome],
  );

  const zerar = useCallback(
    (dia: string, barbeiroId: string | null) => {
      const atuais = lerContagens(cru(nome));
      delete atuais[chaveDe(dia, barbeiroId)];
      gravar(nome, atuais);
    },
    [nome],
  );

  return { contagemDe, pendentes, contar, zerar };
}
