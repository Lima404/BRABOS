/**
 * Aviso no WhatsApp (0054) contra um Supabase LOCAL e uma Meta de mentira.
 * Nenhuma mensagem sai de verdade. Mesmas variáveis do teste do convite, mais
 * BARBOS_TESTE_WHATSAPP: o valor de `segredos` 'whatsapp' no banco local.
 */
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { after, before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";

import {
  avisarAtualizacao,
  baseDaApi,
  configDoWhatsApp,
  enviarEAnotar,
  explicarErro,
  limparVariavel,
  MODELOS,
} from "../lib/whatsapp/meta.ts";
import { assinaturaConfere, lerStatus } from "../lib/whatsapp/status.ts";

const URL_ = process.env.BARBOS_TESTE_URL ?? "http://127.0.0.1:54321";
const CHAVE = process.env.BARBOS_TESTE_CHAVE;
const RAIZ = process.env.BARBOS_TESTE_SEGREDO;
const SEGREDO = process.env.BARBOS_TESTE_WHATSAPP;
if (!["127.0.0.1", "localhost"].includes(new URL(URL_).hostname)) {
  throw new Error("Estes testes criam contas. Só rodam em localhost.");
}
if (!CHAVE || !RAIZ || !SEGREDO) {
  throw new Error("Faltam BARBOS_TESTE_CHAVE, BARBOS_TESTE_SEGREDO ou BARBOS_TESTE_WHATSAPP.");
}
const cliente = (chave) =>
  createClient(URL_, chave, { auth: { persistSession: false, autoRefreshToken: false } });
const raiz = cliente(RAIZ);
const anonimo = cliente(CHAVE);
const certo = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};

async function novaCasa(nome, { pago = true } = {}) {
  const email = `wa-${randomUUID().slice(0, 8)}@teste.local`;
  const c = cliente(CHAVE);
  const { user } = certo(
    await c.auth.signUp({ email, password: "senha-de-teste-1", options: { data: { barbearia: `${nome} ${randomUUID().slice(0, 6)}` } } }),
  );
  certo(await raiz.from("barbearias").update({ pagamento_ativo: pago }).eq("id", user.id));
  const servico = certo(
    await c.from("servicos").insert({ barbearia_id: user.id, nome: "Corte", duracao_min: 30, preco_centavos: 4000 }).select("id").single(),
  ).id;
  const barbeiro = certo(
    await c.from("barbeiros").insert({ nome: "Andre", telefone: "(11) 98765-4321" }).select("id").single(),
  ).id;
  const pessoa = certo(
    await raiz.from("clientes").insert({ barbearia_id: user.id, nome: "PEDRO SILVA", telefone: "11900001111" }).select("id").single(),
  ).id;
  return { id: user.id, c, servico, barbeiro, pessoa };
}
let dia = 1;
async function marcar(casa, extra = {}) {
  dia += 1;
  const data = new Date(Date.now() + dia * 864e5).toISOString().slice(0, 10);
  return certo(
    await raiz.from("agendamentos").insert({
      barbearia_id: casa.id, barbeiro_id: casa.barbeiro, servico_id: casa.servico,
      cliente_id: casa.pessoa, data, horario: "10:00", preco_centavos: 4000, duracao_min: 30, ...extra,
    }).select("id").single(),
  ).id;
}
const ligar = (casa, extra = {}) =>
  casa.c.from("avisos_whatsapp").upsert({ barbearia_id: casa.id, telefone: "11987654321", ...extra });
const doAgendamento = (id, segredo = SEGREDO, c = anonimo) =>
  c.rpc("whatsapp_do_agendamento", { p_segredo: segredo, p_agendamento: id });

let A, B, meta, recebidas, resposta, config;
before(async () => {
  meta = createServer((req, res) => {
    let corpo = "";
    req.on("data", (d) => (corpo += d));
    req.on("end", () => {
      const m = { url: req.url, auth: req.headers.authorization, corpo: JSON.parse(corpo) };
      recebidas.push(m);
      const r = resposta(m);
      res.writeHead(r.status ?? 200, { "content-type": "application/json" });
      res.end(JSON.stringify(r.json));
    });
  });
  await new Promise((ok) => meta.listen(0, "127.0.0.1", ok));
  config = { token: "tok", numeroId: "123", segredo: SEGREDO, base: `http://127.0.0.1:${meta.address().port}` };
  recebidas = [];
  resposta = () => ({ json: { messages: [{ id: "wamid.1" }] } });
  [A, B] = await Promise.all([novaCasa("Casa A"), novaCasa("Casa B")]);
});
after(() => meta.close());

test("sem segredo certo, nenhuma função responde", async () => {
  certo(await ligar(A));
  const id = await marcar(A);
  for (const s of [null, "", "errado"]) {
    assert.equal((await doAgendamento(id, s)).error?.code, "42501");
  }
  assert.equal((await A.c.rpc("whatsapp_teste", { p_segredo: "errado" })).error?.code, "42501");
  assert.equal((await anonimo.rpc("whatsapp_resultado", { p_segredo: "x", p_envio: id, p_mensagem_id: null, p_erro: null })).error?.code, "42501");
  assert.ok((await anonimo.rpc("whatsapp_segredo_confere", { p_segredo: SEGREDO })).error, "a conferência não é pública");
  assert.ok((await anonimo.rpc("whatsapp_teste", { p_segredo: SEGREDO })).error);
  assert.ok((await anonimo.rpc("whatsapp_da_atualizacao", { p_segredo: SEGREDO, p_comunicado: id })).error);
});

test("agendamento avisa uma vez só, mesmo com duas chamadas juntas", async () => {
  const id = await marcar(A);
  const r = await Promise.all([doAgendamento(id), doAgendamento(id), doAgendamento(id)]);
  const cheias = r.map(certo).filter(Boolean);
  assert.equal(cheias.length, 1);
  const a = cheias[0];
  assert.equal(a.telefone, "5511987654321");
  assert.equal(a.cliente, "PEDRO SILVA");
  assert.equal(a.horario, "10:00");
  assert.ok(!JSON.stringify(a).includes("11900001111"));

  const e = await enviarEAnotar(anonimo, config, a.envio, a.telefone, "m", ["x"]);
  assert.deepEqual(e, { ok: true, id: "wamid.1" });
  const linha = certo(await A.c.from("envios_whatsapp").select("*").eq("id", a.envio).single());
  assert.equal(linha.situacao, "aceita");
  assert.equal(linha.mensagem_id, "wamid.1");
});

test("não avisa: desligado, sem número, antigo ou conta parada", async () => {
  assert.equal(certo(await doAgendamento(await marcar(B))), null, "nunca ligou");
  certo(await ligar(B, { agendamentos: false }));
  assert.equal(certo(await doAgendamento(await marcar(B))), null, "desmarcou");
  certo(await ligar(B, { agendamentos: true }));
  const velho = await marcar(B, { criado_em: new Date(Date.now() - 5 * 6e4).toISOString() });
  assert.equal(certo(await doAgendamento(velho)), null, "passou de 2 minutos");
  certo(await raiz.from("barbearias").update({ pagamento_ativo: false }).eq("id", B.id));
  assert.equal(certo(await doAgendamento(await marcar(B))), null, "conta parada");
  certo(await raiz.from("barbearias").update({ pagamento_ativo: true }).eq("id", B.id));
});

test("uma barbearia não vê nem muda o aviso da outra", async () => {
  assert.deepEqual(certo(await B.c.from("avisos_whatsapp").select("barbearia_id")).map((l) => l.barbearia_id), [B.id]);
  assert.equal(certo(await B.c.from("envios_whatsapp").select("id").eq("barbearia_id", A.id)).length, 0);
  assert.ok((await B.c.from("avisos_whatsapp").upsert({ barbearia_id: A.id, telefone: "11911111111" })).error);
  assert.ok((await A.c.from("envios_whatsapp").insert({ barbearia_id: A.id, tipo: "teste", referencia: randomUUID() })).error);
  assert.ok((await anonimo.from("avisos_whatsapp").select("*")).error);
  assert.equal((await ligar(A, { telefone: "123" })).error?.code, "23514");
});

test("o barbeiro da casa não lê nem muda o aviso", async () => {
  const email = `wa-barb-${randomUUID().slice(0, 8)}@teste.local`;
  const { convite } = certo(await A.c.rpc("convidar_barbeiro", { p_email: email, p_barbeiro: A.barbeiro }));
  const c = cliente(CHAVE);
  certo(await c.auth.signUp({ email, password: "senha-de-teste-1", options: { data: { convite_barbeiro: convite.codigo, nome: "Andre" } } }));
  assert.equal(certo(await c.from("avisos_whatsapp").select("*")).length, 0);
  assert.equal(certo(await c.from("envios_whatsapp").select("*")).length, 0);
  assert.ok((await c.from("avisos_whatsapp").upsert({ barbearia_id: A.id, telefone: "11911111111" })).error);
  assert.ok((await c.rpc("whatsapp_teste", { p_segredo: SEGREDO })).error);
});

test("teste tem limite", async () => {
  const pedir = () => A.c.rpc("whatsapp_teste", { p_segredo: SEGREDO });
  const juntos = (await Promise.all([pedir(), pedir()])).map(certo);
  assert.equal(juntos.filter((t) => t.envio).length, 1);
  assert.equal(juntos.filter((t) => t.motivo === "limite").length, 1);
  const recuar = (min) =>
    raiz.from("envios_whatsapp").update({ criado_em: new Date(Date.now() - min * 6e4).toISOString() }).eq("barbearia_id", A.id).eq("tipo", "teste");
  for (let i = 0; i < 4; i++) {
    certo(await recuar(5));
    assert.ok(certo(await pedir()).envio);
  }
  certo(await recuar(5));
  assert.equal(certo(await pedir()).motivo, "limite", "o sexto do dia");
});

test("atualização chega a quem pediu, uma vez, e uma falha não para as outras", async () => {
  certo(await raiz.from("avisos_whatsapp").update({ atualizacoes: false }).neq("barbearia_id", A.id));
  certo(await ligar(B, { telefone: "11911112222", atualizacoes: true }));
  const c = certo(
    await raiz.from("comunicados").insert({ tipo: "atualizacao", versao: `900.${Math.floor(Math.random() * 900)}.${Math.floor(Math.random() * 900)}`, titulo: "Titulo **forte**", texto: "Linha 1\n\nLinha 2 com [link](https://x.y)" }).select("id").single(),
  ).id;
  try {
    recebidas = [];
    resposta = (m) =>
      m.corpo.to === "5511911112222"
        ? { status: 400, json: { error: { code: 131030, message: "x" } } }
        : { json: { messages: [{ id: "wamid.2" }] } };
    assert.deepEqual(await avisarAtualizacao(A.c, config, c), { enviadas: 1, falhas: 1 });
    assert.deepEqual(await avisarAtualizacao(A.c, config, c), { enviadas: 0, falhas: 0 });
    assert.equal(recebidas.length, 2);
    const p = recebidas[0].corpo.template.components[0].parameters.map((x) => x.text);
    assert.equal(p[1], "Titulo forte");
    assert.equal(p[2], "Linha 1 Linha 2 com link");
    assert.equal(recebidas[0].url, "/123/messages");
    const falha = certo(await B.c.from("envios_whatsapp").select("situacao, erro").eq("referencia", c).single());
    assert.equal(falha.situacao, "falhou");
    assert.match(falha.erro, /lista de teste/);

    certo(await raiz.from("envios_whatsapp").delete().eq("referencia", c));
    certo(await raiz.from("comunicados").update({ publicado_em: new Date(Date.now() - 36e5).toISOString() }).eq("id", c));
    assert.deepEqual(await avisarAtualizacao(A.c, config, c), { enviadas: 0, falhas: 0 }, "versão antiga não avisa");
  } finally {
    await raiz.from("comunicados").delete().eq("id", c);
  }
});

test("texto e modelos cabem nas regras da Meta", () => {
  assert.equal(limparVariavel("  a\n\tb     c "), "a b c");
  assert.equal(limparVariavel("**"), "-");
  assert.ok(limparVariavel("palavra ".repeat(200), 500).length <= 500);
  for (const m of MODELOS) {
    const corpo = m.components[0];
    assert.match(m.name, /^[a-z0-9_]+$/);
    assert.ok(!/^\s*\{\{|\}\}\s*$/.test(corpo.text), "não começa nem termina em variável");
    assert.equal(new Set(corpo.text.match(/\{\{\d\}\}/g)).size, corpo.example.body_text[0].length);
    assert.ok(corpo.text.length + 80 + 120 + 500 < 1024);
  }
});

test("o token só sai para a Meta ou para a própria máquina", () => {
  const real = /^https:\/\/graph\.facebook\.com\/v\d+\.0$/;
  assert.match(baseDaApi({}), real);
  for (const ruim of ["https://ladrao.com", "http://localhost:1@ladrao.com", "http://127.0.0.1.x.com:80"]) {
    assert.match(baseDaApi({ WHATSAPP_API_TESTE: ruim }), real);
  }
  assert.equal(configDoWhatsApp({ WHATSAPP_TOKEN: "a", WHATSAPP_NUMERO_ID: "1" }), null);
});

test("a situação só avança, e só com o segredo", async () => {
  const id = `wamid.${randomUUID()}`;
  certo(await raiz.from("envios_whatsapp").insert({ barbearia_id: A.id, tipo: "agendamento", referencia: randomUUID(), situacao: "aceita", mensagem_id: id }));
  const status = (s, erro = null, segredo = SEGREDO, m = id) =>
    anonimo.rpc("whatsapp_status", { p_segredo: segredo, p_mensagem_id: m, p_situacao: s, p_erro: erro });
  const agora = async () => certo(await raiz.from("envios_whatsapp").select("situacao, erro").eq("mensagem_id", id).single());
  assert.equal((await status("lida", null, "errado")).error?.code, "42501");
  assert.equal((await status("aceita")).error?.code, "22023");
  assert.equal(certo(await status("entregue", null, SEGREDO, "wamid.de-outro")), false);
  assert.equal(certo(await status("lida")), true);
  certo(await status("entregue"));
  certo(await status("falhou", "x"));
  assert.deepEqual(await agora(), { situacao: "lida", erro: null });
});

test("webhook: assinatura e leitura do corpo", () => {
  const corpo = JSON.stringify({ a: "ç" });
  const boa = `sha256=${createHmac("sha256", "chave").update(corpo).digest("hex")}`;
  assert.ok(assinaturaConfere(corpo, boa, "chave"));
  assert.ok(!assinaturaConfere(`${corpo} `, boa, "chave"));
  assert.ok(!assinaturaConfere(corpo, boa, "outra"));
  assert.ok(!assinaturaConfere(corpo, "", "chave"));
  const com = (...statuses) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses } }] }] });
  assert.deepEqual(lerStatus(com({ id: "1", status: "sent" }, { id: "2", status: "delivered" }, { id: "3", status: "failed", errors: [{ code: 131042, title: "t" }] }), explicarErro), [
    { mensagemId: "2", situacao: "entregue", erro: null },
    { mensagemId: "3", situacao: "falhou", erro: "Falta forma de pagamento na conta da Meta. (131042)" },
  ]);
  for (const ruim of [null, {}, [], { object: "x" }, { object: "whatsapp_business_account", entry: [{}] }]) assert.deepEqual(lerStatus(ruim, explicarErro), []);
});
