"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import {
  BUCKET_DOS_BARBEIROS,
  CAMINHO_DA_FOTO,
} from "@/lib/barbearia/foto";
import { INSTAGRAM, limparInstagram } from "@/lib/barbearia/tipos";
import { digitosDoTelefone, nomeParaBanco } from "@/lib/formato";
import {
  COOKIE_PERFIL,
  opcoesDoCookieDePerfil,
  perfilValido,
} from "@/lib/supabase/perfil";
import { criarClienteServidor } from "@/lib/supabase/servidor";

export type Resultado = { ok: true } | { ok: false; erro: string };

const SEM_SERVIDOR =
  "Não consegui falar com o servidor. Tente de novo em alguns segundos.";

/** O barbeiro edita o próprio perfil. Quem é ele, o banco sabe pela sessão. */
export async function salvarPerfil(entrada: {
  nome: string;
  telefone: string;
  instagram: string;
}): Promise<Resultado> {
  const nome = nomeParaBanco(entrada.nome);
  if (!nome) return { ok: false, erro: "Escreva seu nome, com letras ou números." };
  if (nome.length > 80) return { ok: false, erro: "O nome está longo demais." };

  const digitos = digitosDoTelefone(entrada.telefone);
  if (digitos.length < 10 || digitos.length > 11) {
    return { ok: false, erro: "Informe um telefone com DDD (10 ou 11 dígitos)." };
  }
  const instagram = limparInstagram(entrada.instagram);
  if (instagram && !INSTAGRAM.test(instagram)) {
    return {
      ok: false,
      erro: "Esse Instagram não parece válido. Use só o usuário, como @joao.silva.",
    };
  }

  try {
    const supabase = await criarClienteServidor();
    const { data, error } = await supabase.rpc("salvar_meu_perfil", {
      p_nome: nome,
      p_telefone: entrada.telefone.trim(),
      p_instagram: instagram,
    });
    if (error || !data) {
      console.error("[BARBOS] salvar perfil:", error?.code ?? "", error?.message ?? "sem perfil");
      return { ok: false, erro: "Não consegui salvar. Recarregue a página e tente de novo." };
    }
  } catch (erro) {
    console.error("[BARBOS] salvar perfil lançou:", erro);
    return { ok: false, erro: SEM_SERVIDOR };
  }
  // O layout inteiro: o nome e a foto também estão no cabeçalho.
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Troca a foto (o arquivo já subiu) ou remove, com `null`. */
export async function salvarFoto(caminho: string | null): Promise<Resultado> {
  if (caminho !== null && !CAMINHO_DA_FOTO.test(caminho)) {
    return { ok: false, erro: "Foto inválida. Escolha outra." };
  }
  try {
    const supabase = await criarClienteServidor();
    const { data: antiga, error } = await supabase.rpc("salvar_minha_foto", {
      p_foto: caminho,
    });
    if (error) {
      console.error("[BARBOS] salvar foto:", error.code ?? "", error.message);
      return { ok: false, erro: "Não consegui salvar a foto. Tente de novo." };
    }
    if (typeof antiga === "string" && antiga !== caminho) {
      const { error: sobra } = await supabase.storage
        .from(BUCKET_DOS_BARBEIROS)
        .remove([antiga]);
      // O perfil já mudou: arquivo que sobrou não é falha de quem salvou.
      if (sobra) console.error("[BARBOS] apagar foto antiga:", sobra.message);
    }
  } catch (erro) {
    console.error("[BARBOS] salvar foto lançou:", erro);
    return { ok: false, erro: SEM_SERVIDOR };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Troca o perfil em uso. O cookie só escolhe; quem confere é o banco. */
export async function trocarPerfil(id: string): Promise<void> {
  if (perfilValido(id)) {
    (await cookies()).set(COOKIE_PERFIL, id, opcoesDoCookieDePerfil);
    revalidatePath("/", "layout");
  }
  redirect("/agenda");
}
