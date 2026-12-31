/**
 * Prepara e confere a conta do WhatsApp na Meta.
 *
 *   npm run whatsapp                          (confere o que falta)
 *   npm run whatsapp -- criar-modelos         (manda os modelos para aprovação)
 *   npm run whatsapp -- testar 11987654321    (manda o hello_world da Meta)
 *   npm run whatsapp -- ligar-webhook         (a Meta passa a contar se chegou)
 *
 * Lê WHATSAPP_TOKEN, WHATSAPP_NUMERO_ID, WHATSAPP_CONTA_ID e WHATSAPP_SEGREDO
 * do .env.local. `ligar-webhook` lê também WHATSAPP_APP_SECRET e
 * WHATSAPP_WEBHOOK_TOKEN, e só funciona com a rota já no ar. Nenhum segredo
 * é mostrado.
 */
import { readFileSync } from "node:fs";

import { baseDaApi, enviarModelo, explicarErro, MODELOS } from "../lib/whatsapp/meta.ts";

const parar = (frase) => {
  console.error(`✗ ${frase}`);
  process.exit(1);
};
const arquivo = {};
try {
  for (const l of readFileSync(".env.local", "utf8").split("\n")) {
    const m = l.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*?)\s*$/);
    if (m) arquivo[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
} catch {
  // Sem .env.local: vale o que estiver no ambiente.
}
const env = { ...arquivo, ...process.env };

const PRECISA = {
  WHATSAPP_TOKEN: "o token de acesso da Meta",
  WHATSAPP_NUMERO_ID: "o ID do número de teste",
  WHATSAPP_CONTA_ID: "o ID da conta do WhatsApp",
  WHATSAPP_SEGREDO: "um valor sorteado: openssl rand -hex 32",
};
const falta = Object.keys(PRECISA).filter((k) => !env[k]?.trim());
if (falta.length) {
  parar(`Falta no .env.local:\n${falta.map((k) => `  ${k} = ${PRECISA[k]}`).join("\n")}`);
}

const base = baseDaApi(env);
async function meta(caminho, corpo) {
  const r = await fetch(`${base}/${caminho}`, {
    method: corpo ? "POST" : "GET",
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: corpo ? JSON.stringify(corpo) : undefined,
    signal: AbortSignal.timeout(15_000),
  }).catch((e) => parar(`Sem resposta da Meta: ${e.name}`));
  const dados = await r.json().catch(() => ({}));
  if (r.ok) return { dados };
  const e = dados.error ?? {};
  return { erro: explicarErro(e.code, e.error_user_msg ?? e.message ?? `HTTP ${r.status}`) };
}

const [comando = "conferir", telefone = ""] = process.argv.slice(2);

const numero = await meta(`${env.WHATSAPP_NUMERO_ID}?fields=display_phone_number,verified_name`);
if (numero.erro) parar(`Número: ${numero.erro}`);
console.log(`✓ Número ${numero.dados.display_phone_number} (${numero.dados.verified_name ?? "sem nome"})`);

if (comando === "testar") {
  const digitos = telefone.replace(/\D/g, "");
  if (!/^[1-9]\d{9,10}$/.test(digitos)) parar("Diga o celular com DDD, sem o 55.");
  const r = await enviarModelo(
    { token: env.WHATSAPP_TOKEN, numeroId: env.WHATSAPP_NUMERO_ID, segredo: "", base },
    `55${digitos}`,
    "hello_world",
    [],
    "en_US",
  );
  if (!r.ok) parar(r.erro);
  console.log("✓ A Meta aceitou a mensagem. Confira o celular.");
} else if (comando === "ligar-webhook") {
  const chave = env.WHATSAPP_APP_SECRET?.trim();
  const verificador = env.WHATSAPP_WEBHOOK_TOKEN?.trim();
  if (!chave || !verificador) {
    parar("Falta WHATSAPP_APP_SECRET ou WHATSAPP_WEBHOOK_TOKEN no .env.local.");
  }
  const app = await meta("app?fields=id");
  if (app.erro) parar(`App: ${app.erro}`);
  // Esta chamada é do APP, não do usuário do sistema: o token é id|chave.
  const r = await fetch(`${base}/${app.dados.id}/subscriptions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      object: "whatsapp_business_account",
      callback_url: "https://www.barboss.com.br/api/whatsapp/webhook",
      verify_token: verificador,
      fields: "messages",
      access_token: `${app.dados.id}|${chave}`,
    }),
    signal: AbortSignal.timeout(20_000),
  }).catch((e) => parar(`Sem resposta da Meta: ${e.name}`));
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) parar(`Endereço: ${dados.error?.message ?? `HTTP ${r.status}`}`);
  const conta = await meta(`${env.WHATSAPP_CONTA_ID}/subscribed_apps`, {});
  if (conta.erro) parar(`Conta: ${conta.erro}`);
  console.log("✓ A Meta vai avisar se cada mensagem chegou.");
} else if (comando === "conferir" || comando === "criar-modelos") {
  const lista = await meta(
    `${env.WHATSAPP_CONTA_ID}/message_templates?fields=name,status,category,language,rejected_reason&limit=200`,
  );
  if (lista.erro) parar(`Modelos: ${lista.erro}`);
  let faltou = false;
  for (const m of MODELOS) {
    const ja = lista.dados.data?.find((x) => x.name === m.name && x.language === m.language);
    if (ja) {
      const motivo = ja.rejected_reason && ja.rejected_reason !== "NONE" ? `, ${ja.rejected_reason}` : "";
      console.log(`${ja.status === "APPROVED" ? "✓" : "…"} ${m.name}: ${ja.status} (${ja.category}${motivo})`);
    } else if (comando === "criar-modelos") {
      const r = await meta(`${env.WHATSAPP_CONTA_ID}/message_templates`, m);
      console.log(r.erro ? `✗ ${m.name}: ${r.erro}` : `✓ ${m.name}: enviado (${r.dados.status})`);
      if (r.erro) process.exitCode = 1;
    } else {
      faltou = true;
      console.log(`✗ ${m.name}: não existe`);
    }
  }
  if (faltou) console.log("\nPara criar: npm run whatsapp -- criar-modelos");
} else {
  parar(`Não conheço "${comando}". Use conferir, criar-modelos, testar ou ligar-webhook.`);
}
