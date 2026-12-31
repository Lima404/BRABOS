/**
 * Publica um patch note com as fotos, pela API, com a conta admin.
 *
 *   npm run patch:publicar -- ../saidas/patch-1.0.2/patch.json              (só confere)
 *   npm run patch:publicar -- ../saidas/patch-1.0.2/patch.json --publicar   (publica)
 *   npm run patch:publicar -- ../saidas/patch-1.0.2/patch.json --corrigir   (corrige a do ar)
 *
 * `--corrigir` reescreve a versão JÁ publicada com o mesmo número, sem avisar
 * ninguém de novo. O texto do ar tem que ser o do arquivo ou o do último
 * commit dele; se não for, ele para — alguém pode ter corrigido pela tela.
 *
 * É o mesmo caminho da tela (Painel Admin → Notificações): entra com a conta
 * de `.env.local`, sobe as fotos no bucket e chama `salvar_atualizacao`.
 * Quem recusa quem não é admin é o banco. Publicar é imediato e chega a
 * TODAS as barbearias. Com o WhatsApp configurado no `.env.local` (0054),
 * também manda mensagem para quem pediu; `--corrigir` não manda.
 *
 * Se a publicação falhar, as fotos que subiram são apagadas.
 */
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, resolve } from "node:path";

import { createClient } from "@supabase/supabase-js";

import { avisarAtualizacao, configDoWhatsApp } from "../lib/whatsapp/meta.ts";

const APELIDO_DO_ADMIN = "BARBOS";
const BUCKET = "patch-notes";
const TIPOS = { ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
const FOTO_BYTES_MAX = 5 * 1024 * 1024;

function parar(frase) {
  console.error(`✗ ${frase}`);
  process.exit(1);
}

function lerEnvLocal() {
  try {
    return Object.fromEntries(
      readFileSync(".env.local", "utf8")
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith("#"))
        .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
    );
  } catch {
    return {};
  }
}

const [arquivo, ...opcoes] = process.argv.slice(2);
if (!arquivo) parar("Diga o arquivo: npm run patch:publicar -- caminho/patch.json");
const corrigir = opcoes.includes("--corrigir");
const publicar = opcoes.includes("--publicar") || corrigir;

// ---------- o conteúdo, com os limites do banco ----------
const patch = JSON.parse(readFileSync(arquivo, "utf8"));
const pasta = dirname(resolve(arquivo));
const problemas = [];
const medir = (nome, texto, max) => {
  const n = String(texto ?? "").trim().length;
  if (n < 1 || n > max) problemas.push(`${nome}: ${n} letras (de 1 a ${max})`);
};
if (!/^\d{1,3}(\.\d{1,3}){1,2}$/.test(patch.versao ?? "")) problemas.push("versão fora do formato 1.2");
medir("título", patch.titulo, 120);
medir("resumo", patch.texto, 5000);
if (!Array.isArray(patch.secoes) || patch.secoes.length < 1 || patch.secoes.length > 30) {
  parar("O patch note precisa de 1 a 30 seções.");
}
for (const s of patch.secoes) {
  medir(`seção "${s.titulo}"`, s.titulo, 60);
  medir(`texto de "${s.titulo}"`, s.texto, 5000);
  if (s.link && !/^(https?:\/\/\S+|\/([^/\\\s]\S*)?)$/.test(s.link)) problemas.push(`link inválido em "${s.titulo}"`);
  if (s.link_rotulo && (!s.link || s.link_rotulo.length > 40)) problemas.push(`texto do link em "${s.titulo}"`);
  if ((s.fotos ?? []).length > 6) problemas.push(`mais de 6 fotos em "${s.titulo}"`);
  for (const f of s.fotos ?? []) {
    try {
      if (!TIPOS[extname(f)]) problemas.push(`foto ${f}: só png, jpg ou webp`);
      else if (statSync(resolve(pasta, f)).size > FOTO_BYTES_MAX) problemas.push(`foto ${f}: passa de 5 MB`);
    } catch {
      problemas.push(`foto ${f}: não existe`);
    }
  }
}
if (problemas.length) parar(`Corrija antes:\n  - ${problemas.join("\n  - ")}`);

console.log(`✓ Versão ${patch.versao}: ${patch.titulo}`);
for (const s of patch.secoes) console.log(`  · ${s.titulo} (${(s.fotos ?? []).length} fotos)`);
if (!publicar) {
  console.log("\nSó conferi. Para publicar de verdade, repita com --publicar.");
  process.exit(0);
}

// ---------- publicar ----------
const env = { ...lerEnvLocal(), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const chave = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!url || !chave) parar("Falta URL ou chave do Supabase em .env.local.");
if (!env.BARBOS_EMAIL_TESTE || !env.BARBOS_SENHA_TESTE) {
  parar("Falta BARBOS_EMAIL_TESTE e BARBOS_SENHA_TESTE (a conta admin) em .env.local.");
}

const supabase = createClient(url, chave, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const { error: erroDeLogin } = await supabase.auth.signInWithPassword({
  email: env.BARBOS_EMAIL_TESTE,
  password: env.BARBOS_SENHA_TESTE,
});
if (erroDeLogin) parar(`Não consegui entrar: ${erroDeLogin.message}`);

const { data: barbearia } = await supabase.from("barbearias").select("slug, admin").single();
if (barbearia?.slug !== APELIDO_DO_ADMIN || barbearia?.admin !== true) {
  parar(`Essa conta não é a admin (apelido "${barbearia?.slug ?? "?"}"). Nada foi publicado.`);
}

// ---------- a versão que já está no ar ----------
let noAr = null;
if (corrigir) {
  const { data, error } = await supabase.rpc("admin_comunicados");
  if (error) parar(`Não consegui ler as versões: ${error.message}`);
  noAr = data.find((c) => c.tipo === "atualizacao" && c.versao === patch.versao);
  if (!noAr) parar(`A versão ${patch.versao} não está publicada.`);
  const textos = (c) =>
    JSON.stringify([
      c.titulo.trim(),
      c.texto.trim(),
      c.secoes.map((s) => [s.titulo.trim(), s.texto.trim(), s.link ?? null, s.link_rotulo ?? null]),
    ]);
  const conhecidos = [textos(patch)];
  try {
    const commitado = execFileSync("git", ["show", `HEAD:./${basename(arquivo)}`], {
      cwd: pasta,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    conhecidos.push(textos(JSON.parse(commitado)));
  } catch {
    // Arquivo ainda fora do git: sobra só a comparação com ele mesmo.
  }
  if (!conhecidos.includes(textos(noAr))) {
    parar("O texto publicado não é o do arquivo nem o do último commit. Nada foi trocado.");
  }
}

const subidas = [];
try {
  const secoes = [];
  for (const s of patch.secoes) {
    const fotos = [];
    for (const f of s.fotos ?? []) {
      const caminho = `${randomUUID()}${extname(f)}`;
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(caminho, readFileSync(resolve(pasta, f)), { contentType: TIPOS[extname(f)] });
      if (error) throw new Error(`foto ${f}: ${error.message}`);
      subidas.push(caminho);
      fotos.push(caminho);
    }
    secoes.push({ ...s, fotos, link: s.link ?? null, link_rotulo: s.link_rotulo ?? null });
  }

  const { data: id, error } = await supabase.rpc("salvar_atualizacao", {
    p_id: noAr?.id ?? null,
    p_versao: patch.versao,
    p_titulo: patch.titulo,
    p_texto: patch.texto,
    p_secoes: secoes,
  });
  if (error) throw new Error(`${error.message} ${error.details ?? ""}`);
  console.log(`\n✓ ${corrigir ? "Corrigida" : "Publicada"}: ${id} (${subidas.length} fotos)`);

  // Já está publicada: falha aqui não pode desfazer nada.
  const whatsapp = corrigir ? null : configDoWhatsApp(env);
  if (whatsapp) {
    try {
      const { enviadas, falhas } = await avisarAtualizacao(supabase, whatsapp, id);
      console.log(`✓ WhatsApp: ${enviadas} enviadas, ${falhas} com falha`);
    } catch (erro) {
      console.error(`! O WhatsApp não saiu: ${erro.message}`);
    }
  }

  // As fotos antigas só saem DEPOIS que o banco gravou as novas.
  const antigas = noAr ? noAr.secoes.flatMap((s) => s.fotos ?? []) : [];
  if (antigas.length) {
    const { error: sobra } = await supabase.storage.from(BUCKET).remove(antigas);
    if (sobra) console.error(`! As fotos antigas ficaram no bucket: ${sobra.message}`);
  }
} catch (erro) {
  if (subidas.length) await supabase.storage.from(BUCKET).remove(subidas);
  parar(`Nada foi publicado. ${erro.message}`);
} finally {
  await supabase.auth.signOut({ scope: "local" });
}
