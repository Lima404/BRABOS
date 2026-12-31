"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { SENHA_MINIMA } from "@/lib/auth/senha";
import { digitosDoTelefone, nomeParaBanco } from "@/lib/formato";
import { COOKIE_PERFIL, opcoesDoCookieDePerfil } from "@/lib/supabase/perfil";
import { criarClienteServidor } from "@/lib/supabase/servidor";

/**
 * O aceite do convite de barbeiro (0052).
 *
 * O código chega no CORPO da ação, nunca no endereço, e não vai para o log.
 * E-mail, barbearia e profissional saem sempre do convite lido no banco: o
 * que o navegador mandar sobre isso é ignorado.
 */

export type ConviteAberto =
  | {
      estado: "valido";
      barbearia: string;
      email: string;
      /** O nome no cadastro da barbearia. Null = profissional novo. */
      nome: string | null;
      novo: boolean;
      temConta: boolean;
      /** Quem está logado neste navegador agora. */
      sessao: string | null;
    }
  | { estado: "invalido" | "expirado" | "cancelado" | "usado" | "erro" };

const CODIGO = /^[0-9a-f]{64}$/;

export async function abrirConvite(codigo: string): Promise<ConviteAberto> {
  if (!CODIGO.test(codigo)) return { estado: "invalido" };
  try {
    const supabase = await criarClienteServidor();
    const [{ data, error }, sessao] = await Promise.all([
      supabase.rpc("ver_convite_barbeiro", { p_codigo: codigo }),
      supabase.auth.getUser(),
    ]);
    if (error) {
      console.error("[BARBOS] abrir convite:", error.code ?? "", error.message);
      return { estado: "erro" };
    }
    return data.estado === "valido"
      ? { ...data, sessao: sessao.data.user?.email ?? null }
      : data;
  } catch (erro) {
    console.error("[BARBOS] abrir convite lançou:", (erro as Error).message);
    return { estado: "erro" };
  }
}

export type RespostaDoAceite = {
  erro: string;
  /** O convite mudou de estado: a tela lê de novo. */
  reler?: boolean;
};

/** Os motivos de `vincular_barbeiro` (0052), pelo `hint` do erro. */
const MOTIVOS: Record<string, RespostaDoAceite> = {
  invalido: { erro: "Esse convite não existe.", reler: true },
  usado: { erro: "Esse convite já foi usado.", reler: true },
  cancelado: { erro: "Esse convite foi cancelado.", reler: true },
  expirado: { erro: "Esse convite expirou.", reler: true },
  outro_email: { erro: "Esse convite é de outro e-mail.", reler: true },
  ja_vinculado: { erro: "Sua conta já faz parte da equipe dessa barbearia. É só entrar." },
  dados: { erro: "Informe seu nome e um telefone com DDD." },
};

const SEM_SERVIDOR: RespostaDoAceite = {
  erro: "Não consegui falar com o servidor. Tente de novo em instantes.",
};

type Dados = { nome: string; telefone: string };

function conferirDados(d: Dados): RespostaDoAceite | null {
  if (!nomeParaBanco(d.nome)) return { erro: "Escreva seu nome." };
  const n = digitosDoTelefone(d.telefone).length;
  return n < 10 || n > 11
    ? { erro: "Informe um telefone com DDD (10 ou 11 dígitos)." }
    : null;
}

type Cliente = Awaited<ReturnType<typeof criarClienteServidor>>;

async function vincular(
  supabase: Cliente,
  codigo: string,
  dados: Dados | null,
): Promise<RespostaDoAceite | null> {
  const { data, error } = await supabase.rpc("aceitar_convite_barbeiro", {
    p_codigo: codigo,
    p_nome: dados ? nomeParaBanco(dados.nome) : null,
    p_telefone: dados?.telefone ?? null,
  });
  if (error) {
    console.error("[BARBOS] aceitar convite:", error.code ?? "", error.hint ?? error.message);
    return MOTIVOS[error.hint ?? ""] ?? SEM_SERVIDOR;
  }
  // Abre já como barbeiro DESTA casa. Os outros perfis da conta ficam.
  (await cookies()).set(COOKIE_PERFIL, data as string, opcoesDoCookieDePerfil);
  return null;
}

/** Primeiro acesso: cria a conta e o vínculo, os dois ou nenhum. */
export async function concluirCadastro(
  codigo: string,
  entrada: Dados & { senha: string; confirmacao: string },
): Promise<RespostaDoAceite> {
  const convite = await abrirConvite(codigo);
  if (convite.estado === "erro") return SEM_SERVIDOR;
  if (convite.estado !== "valido") return MOTIVOS[convite.estado];
  if (convite.temConta) {
    return { erro: "Esse e-mail já tem conta. Entre com a sua senha.", reler: true };
  }
  if (convite.novo) {
    const problema = conferirDados(entrada);
    if (problema) return problema;
  }
  if (entrada.senha.length < SENHA_MINIMA) {
    return { erro: `A senha precisa de pelo menos ${SENHA_MINIMA} caracteres.` };
  }
  if (entrada.senha !== entrada.confirmacao) {
    return { erro: "As duas senhas não são iguais. Digite de novo." };
  }

  try {
    const supabase = await criarClienteServidor();
    const { data, error } = await supabase.auth.signUp({
      email: convite.email,
      password: entrada.senha,
      options: {
        // Lido por `ao_criar_usuario`, que vincula na MESMA transação em que
        // a conta nasce e apaga o código da conta em seguida.
        data: {
          convite_barbeiro: codigo,
          ...(convite.novo
            ? { nome: nomeParaBanco(entrada.nome), telefone: entrada.telefone.trim() }
            : {}),
        },
      },
    });

    if (error) {
      console.error(`[BARBOS] cadastro do barbeiro — ${error.name} ${error.code ?? ""}: ${error.message}`);
      if (error.code === "weak_password") {
        return { erro: "Essa senha é fácil de adivinhar. Escolha outra." };
      }
      if (error.code?.includes("rate_limit")) {
        return { erro: "Muitas tentativas seguidas. Espere um minuto e tente de novo." };
      }
      // O gatilho recusou (outro aceite chegou antes) ou a conta já existe:
      // o Auth não diz qual, então a tela lê o convite de novo.
      return { erro: "Não consegui concluir o cadastro. Tente de novo.", reler: true };
    }
    if (!data.session) {
      // Só com a confirmação de e-mail ligada no Supabase.
      return { erro: "Conta criada. Confirme o seu e-mail pelo link que enviamos e depois entre." };
    }
    (await cookies()).delete(COOKIE_PERFIL);
  } catch (erro) {
    console.error("[BARBOS] cadastro do barbeiro lançou:", (erro as Error).message);
    return SEM_SERVIDOR;
  }
  redirect("/agenda");
}

/**
 * Quem já tem conta. Com `senha`, entra primeiro; sem, usa a sessão aberta.
 * A senha só confere: nada aqui troca a senha de ninguém.
 */
export async function aceitarConvite(
  codigo: string,
  entrada: Dados & { senha?: string },
): Promise<RespostaDoAceite> {
  const convite = await abrirConvite(codigo);
  if (convite.estado === "erro") return SEM_SERVIDOR;
  if (convite.estado !== "valido") return MOTIVOS[convite.estado];
  if (convite.novo) {
    const problema = conferirDados(entrada);
    if (problema) return problema;
  }

  try {
    const supabase = await criarClienteServidor();
    if (entrada.senha !== undefined) {
      const { error } = await supabase.auth.signInWithPassword({
        email: convite.email,
        password: entrada.senha,
      });
      if (error) {
        console.error(`[BARBOS] login no convite — ${error.name} ${error.code ?? ""}`);
        return {
          erro:
            error.code === "invalid_credentials"
              ? "Senha incorreta. É a mesma que você já usa na Barbos."
              : error.code?.includes("rate_limit")
                ? "Muitas tentativas seguidas. Espere um minuto e tente de novo."
                : SEM_SERVIDOR.erro,
        };
      }
    }
    const recusa = await vincular(supabase, codigo, convite.novo ? entrada : null);
    if (recusa) return recusa;
  } catch (erro) {
    console.error("[BARBOS] aceitar convite lançou:", (erro as Error).message);
    return SEM_SERVIDOR;
  }
  redirect("/agenda");
}

/** Sai só DESTE navegador, e a tela do convite continua aberta. */
export async function sairDaOutraConta(): Promise<void> {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut({ scope: "local" });
  (await cookies()).delete(COOKIE_PERFIL);
}
