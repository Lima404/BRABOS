"use client";

import { useSyncExternalStore } from "react";

import {
  CATEGORIAS,
  COOKIE_DA_ESCOLHA,
  DIAS_DA_ESCOLHA,
  TODAS,
  VERSAO_DA_ESCOLHA,
  type Categoria,
} from "@/lib/cookies/categorias";

/**
 * A escolha de cookies, no navegador: ler, gravar e abrir o painel. O que
 * pode ser escolhido está em `categorias.ts`, que o servidor também lê.
 */

/** Para o navegador que recusa cookie: a escolha vale até fechar a aba. */
let naMemoria: string | null = null;
const ouvintes = new Set<() => void>();

function cru(): string | null {
  const prefixo = `${COOKIE_DA_ESCOLHA}=`;
  const achado = document.cookie
    .split("; ")
    .find((c) => c.startsWith(prefixo))
    ?.slice(prefixo.length);
  const valor = achado ?? naMemoria;
  // Escolha de uma versão antiga da lista não responde pela lista de hoje.
  return valor?.split(".")[0] === VERSAO_DA_ESCOLHA ? valor : null;
}

function categoriasDe(valor: string | null): Categoria[] {
  const partes = valor?.split(".").slice(1) ?? [];
  return TODAS.filter((c) => partes.includes(c));
}

/**
 * Pode gravar isto no navegador? Sem resposta ainda, a resposta é NÃO:
 * ignorar o aviso não é aceitar.
 */
export function podeGuardar(categoria: Categoria): boolean {
  if (typeof document === "undefined") return false;
  return categoriasDe(cru()).includes(categoria);
}

export function guardarEscolha(aceitas: readonly Categoria[]): void {
  const valor = [VERSAO_DA_ESCOLHA, ...TODAS.filter((c) => aceitas.includes(c))].join(".");
  naMemoria = valor;
  const seguro = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE_DA_ESCOLHA}=${valor}; Path=/; Max-Age=${DIAS_DA_ESCOLHA * 86400}; SameSite=Lax${seguro}`;

  // Recusar também apaga o que já estava gravado, inclusive de antes de o
  // aviso existir.
  for (const { id, chaves } of CATEGORIAS) {
    if (aceitas.includes(id)) continue;
    for (const chave of chaves) {
      try {
        localStorage.removeItem(chave);
      } catch {
        // Armazenamento bloqueado: não havia nada para apagar.
      }
    }
  }
  ouvintes.forEach((avisar) => avisar());
}

function ouvir(avisar: () => void): () => void {
  ouvintes.add(avisar);
  return () => ouvintes.delete(avisar);
}

export type Escolha =
  /** Servidor, ou antes de hidratar: ainda não dá para saber. */
  | { estado: "desconhecida" }
  | { estado: "pendente" }
  | { estado: "feita"; aceitas: Categoria[] };

const NO_SERVIDOR = "?";

export function useEscolha(): Escolha {
  const valor = useSyncExternalStore<string | null>(ouvir, cru, () => NO_SERVIDOR);
  if (valor === NO_SERVIDOR) return { estado: "desconhecida" };
  if (valor === null) return { estado: "pendente" };
  return { estado: "feita", aceitas: categoriasDe(valor) };
}

// ---------- abrir o painel de escolha de qualquer lugar ----------

const ABRIR = "barbos:escolher-cookies";

export function abrirEscolha(): void {
  window.dispatchEvent(new Event(ABRIR));
}

export function aoPedirEscolha(abrir: () => void): () => void {
  window.addEventListener(ABRIR, abrir);
  return () => window.removeEventListener(ABRIR, abrir);
}
