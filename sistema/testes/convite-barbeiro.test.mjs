/**
 * Convite, vínculo e isolamento do barbeiro (0052), contra um Supabase LOCAL
 * de verdade: login, RLS, gatilhos e Storage, sem imitação.
 *
 *   npm run teste:banco
 *
 * Precisa de BARBOS_TESTE_URL, BARBOS_TESTE_CHAVE (publishable) e
 * BARBOS_TESTE_SEGREDO (secret), as três do `supabase start`. Cria contas e
 * barbearias, então RECUSA rodar fora de localhost.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.BARBOS_TESTE_URL ?? "http://127.0.0.1:54321";
const CHAVE = process.env.BARBOS_TESTE_CHAVE;
const SEGREDO = process.env.BARBOS_TESTE_SEGREDO;
if (!["127.0.0.1", "localhost"].includes(new URL(URL_).hostname)) {
  throw new Error("Estes testes criam contas. Só rodam em localhost.");
}
if (!CHAVE || !SEGREDO) throw new Error("Faltam BARBOS_TESTE_CHAVE e BARBOS_TESTE_SEGREDO.");

const SENHA = "senha-de-teste-1";
const opcoes = (perfil) => ({
  auth: { persistSession: false, autoRefreshToken: false },
  global: perfil ? { headers: { "x-barbos-perfil": perfil } } : {},
});
const raiz = createClient(URL_, SEGREDO, opcoes());
const anonimo = () => createClient(URL_, CHAVE, opcoes());
const email = (nome) => `${nome}-${randomUUID().slice(0, 8)}@teste.local`;

const certo = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};
async function entrar(quem, perfil, senha = SENHA) {
  const c = createClient(URL_, CHAVE, opcoes(perfil));
  certo(await c.auth.signInWithPassword({ email: quem, password: senha }));
  return c;
}
async function cadastrar(quem, dados, senha = SENHA) {
  const c = anonimo();
  const r = await c.auth.signUp({ email: quem, password: senha, options: { data: dados } });
  return { c, ...r };
}
const somar = (dias) => {
  const d = new Date(Date.now() + dias * 864e5);
  // Meio-dia UTC: longe da virada do dia no fuso da barbearia.
  d.setUTCHours(12);
  return d.toISOString().slice(0, 10);
};
/** Próxima data daqui a `min` dias ou mais que não cai no domingo. */
function diaUtil(min) {
  let n = min;
  while (new Date(`${somar(n)}T12:00:00Z`).getUTCDay() === 0) n++;
  return somar(n);
}

async function novaCasa(nome) {
  const quem = email("dona");
  const { data, error } = await cadastrar(quem, { barbearia: `${nome} ${randomUUID().slice(0, 6)}` });
  assert.equal(error, null, error?.message);
  const dona = await entrar(quem);
  const id = data.user.id;
  const servico = certo(
    await dona.from("servicos")
      .insert({ barbearia_id: id, nome: "Corte", duracao_min: 30, preco_centavos: 4000 })
      .select("id").single(),
  ).id;
  const casa = certo(await dona.from("barbearias").select("slug").single());
  const barbeiro = async (n) =>
    certo(await dona.from("barbeiros").insert({ nome: n, telefone: "(11) 98765-4321" }).select("id").single()).id;
  return { id, email: quem, dona, servico, slug: casa.slug, barbeiro };
}
const convidar = async (casa, quem, barbeiro = null) =>
  certo(await casa.dona.rpc("convidar_barbeiro", { p_email: quem, p_barbeiro: barbeiro }));
const ver = async (codigo) => certo(await anonimo().rpc("ver_convite_barbeiro", { p_codigo: codigo }));

let A, B;
before(async () => {
  [A, B] = await Promise.all([novaCasa("Casa A"), novaCasa("Casa B")]);
});

test("João mantém o ID e os mesmos 200 agendamentos", async () => {
  const joao = await A.barbeiro("Joao Silva");
  const linhas = Array.from({ length: 200 }, (_, i) => ({
    barbearia_id: A.id, barbeiro_id: joao, servico_id: A.servico, cliente_nome: `Cliente ${i}`,
    data: somar(Math.floor(i / 10) - 10), horario: `${String(8 + (i % 10)).padStart(2, "0")}:00`,
    preco_centavos: 4000, duracao_min: 30, estado: i < 100 ? "concluido" : "agendado",
  }));
  certo(await A.dona.from("agendamentos").insert(linhas));
  const foto = async (c) =>
    certo(await c.from("agendamentos").select("*").eq("barbeiro_id", joao).order("id"));
  const antes = await foto(A.dona);
  const barbeiroAntes = certo(await A.dona.from("barbeiros").select("*").eq("id", joao).single());
  assert.equal(antes.length, 200);

  const quem = email("joao");
  const { convite } = await convidar(A, quem, joao);
  const { data, error } = await cadastrar(quem, { convite_barbeiro: convite.codigo, nome: "Outro Nome" });
  assert.equal(error, null, error?.message);
  assert.ok(data.session, "a conta nova já entra");

  assert.deepEqual(await foto(A.dona), antes, "nada mudou nos agendamentos");
  const barbeiroDepois = certo(await A.dona.from("barbeiros").select("*").eq("id", joao).single());
  assert.equal(barbeiroAntes.user_id, null);
  assert.equal(barbeiroDepois.user_id, data.user.id);
  assert.deepEqual(
    { ...barbeiroDepois, user_id: null, atualizado_em: null },
    { ...barbeiroAntes, atualizado_em: null },
    "só o vínculo mudou",
  );

  // Sai, entra de novo e encontra a mesma agenda.
  const eu = await entrar(quem);
  assert.deepEqual(await foto(eu), antes);
  const acesso = certo(await eu.rpc("meu_acesso"));
  assert.equal(acesso.papel, "barbeiro");
  assert.equal(acesso.barbeiro.id, joao);
  assert.equal(acesso.barbearia.telefone, null);
  // E não ganhou uma barbearia.
  assert.deepEqual(certo(await raiz.from("barbearias").select("id").eq("id", data.user.id)), []);
  assert.equal((await ver(convite.codigo)).estado, "usado");
});

test("abrir o link não gasta, e gerar de novo devolve o mesmo convite", async () => {
  const quem = email("novo");
  const um = await convidar(A, quem.toUpperCase());
  for (let i = 0; i < 3; i++) assert.equal((await ver(um.convite.codigo)).estado, "valido");
  const dois = await convidar(A, quem);
  assert.equal(dois.jaExistia, true);
  assert.deepEqual(dois.convite, um.convite);
  const lista = certo(await A.dona.rpc("convites_da_equipe"));
  assert.deepEqual(lista.find((c) => c.email === quem), um.convite);
});

test("dez cliques no mesmo instante geram um convite só", async () => {
  const quem = email("cliques");
  const r = await Promise.all(Array.from({ length: 10 }, () => convidar(A, quem)));
  assert.equal(new Set(r.map((x) => x.convite.codigo)).size, 1);
});

test("profissional novo nasce uma vez, com nome e telefone", async () => {
  const quem = email("novato");
  const { convite } = await convidar(A, quem);
  const visto = await ver(convite.codigo);
  assert.equal(visto.novo, true);
  assert.equal(visto.temConta, false);

  // Sem os dados, a conta inteira é desfeita, e dá para tentar de novo.
  const falha = await cadastrar(quem, { convite_barbeiro: convite.codigo, nome: "Novato" });
  assert.ok(falha.error);
  assert.equal((await ver(convite.codigo)).temConta, false);

  const dados = { convite_barbeiro: convite.codigo, nome: "Novato Souza", telefone: "(11) 91234-5678" };
  const tentativas = await Promise.all([cadastrar(quem, dados), cadastrar(quem, dados), cadastrar(quem, dados)]);
  assert.equal(tentativas.filter((t) => !t.error).length, 1);
  assert.equal(certo(await A.dona.from("barbeiros").select("id").eq("nome", "Novato Souza")).length, 1);
});

test("sem convite válido, ou com outro e-mail, a conta de barbeiro não nasce", async () => {
  const quem = email("certo");
  const { convite } = await convidar(A, quem);
  const dados = { nome: "Fulano de Tal", telefone: "(11) 91234-5678" };
  assert.ok((await cadastrar(email("outro"), { ...dados, convite_barbeiro: convite.codigo })).error);
  assert.ok((await cadastrar(email("chute"), { ...dados, convite_barbeiro: "f".repeat(64) })).error);
  assert.equal((await ver(convite.codigo)).estado, "valido");
});

test("cancelado, vencido e substituído não aceitam", async () => {
  const dados = { nome: "Fulano de Tal", telefone: "(11) 91234-5678" };
  const a = (await convidar(A, email("cancela"))).convite;
  assert.equal(certo(await A.dona.rpc("cancelar_convite_barbeiro", { p_id: a.id })), true);
  assert.equal((await ver(a.codigo)).estado, "cancelado");
  assert.ok((await cadastrar(a.email, { ...dados, convite_barbeiro: a.codigo })).error);

  const b = (await convidar(A, email("vence"))).convite;
  certo(await raiz.from("convites_barbeiro").update({ expira_em: new Date(0).toISOString() }).eq("id", b.id));
  assert.equal((await ver(b.codigo)).estado, "expirado");
  assert.ok((await cadastrar(b.email, { ...dados, convite_barbeiro: b.codigo })).error);
  const naLista = certo(await A.dona.rpc("convites_da_equipe")).find((c) => c.id === b.id);
  assert.equal(naLista.situacao, "expirado");
  assert.equal(naLista.codigo, null);

  const c = (await convidar(A, b.email)).convite;
  assert.notEqual(c.codigo, b.codigo);
  assert.equal((await ver(b.codigo)).estado, "cancelado");
  assert.equal((await ver(c.codigo)).estado, "valido");
});

test("conta existente aceita com a senha atual e mantém a própria barbearia", async () => {
  const destino = await A.barbeiro("Dona B Tambem Corta");
  const { convite } = await convidar(A, B.email, destino);
  assert.equal((await ver(convite.codigo)).temConta, true);

  // Sessão de outro e-mail não aceita.
  const outro = await A.dona.rpc("aceitar_convite_barbeiro", { p_codigo: convite.codigo });
  assert.equal(outro.error.hint, "outro_email");
  assert.ok((await anonimo().rpc("aceitar_convite_barbeiro", { p_codigo: convite.codigo })).error);

  // Cinco aceites juntos: um vínculo, e a repetição responde igual.
  const r = await Promise.all(
    Array.from({ length: 5 }, () => B.dona.rpc("aceitar_convite_barbeiro", { p_codigo: convite.codigo })),
  );
  for (const x of r) assert.equal(certo(x), destino);

  // Sem escolher perfil, a dona continua dona, com a senha de antes.
  const comoDona = await entrar(B.email);
  assert.equal(certo(await comoDona.rpc("meu_acesso")).papel, "barbearia");
  assert.equal(certo(await comoDona.from("servicos").select("id")).length, 1);

  // Escolhendo, vê SÓ a casa A — as duas não se misturam.
  const comoBarbeiro = await entrar(B.email, destino);
  const acesso = certo(await comoBarbeiro.rpc("meu_acesso"));
  assert.equal(acesso.papel, "barbeiro");
  assert.equal(acesso.barbearia.id, A.id);
  assert.equal(acesso.perfis.length, 2);
  assert.deepEqual(certo(await comoBarbeiro.from("servicos").select("id")), [{ id: A.servico }]);
  const equipe = certo(await comoBarbeiro.from("barbeiros").select("id, barbearia_id"));
  assert.ok(equipe.some((b) => b.id === destino));
  assert.ok(equipe.every((b) => b.barbearia_id === A.id));
});

test("um barbeiro com conta não recebe outro convite", async () => {
  const id = await A.barbeiro("Ja Vinculado");
  const quem = email("ja");
  const { convite } = await convidar(A, quem, id);
  certo(await cadastrar(quem, { convite_barbeiro: convite.codigo }));
  assert.equal((await convidar(A, email("x"), id)).motivo, "vinculado");
  assert.equal((await convidar(A, quem)).motivo, "vinculado");
  // De outra casa: nem enxerga o barbeiro.
  assert.equal((await convidar(B, email("y"), id)).motivo, "barbeiro");
  const acessos = certo(await A.dona.rpc("acessos_da_equipe"));
  assert.equal(acessos.find((a) => a.barbeiro_id === id).email, quem);
});

test("o barbeiro opera a casa inteira, e não alcança gestão nem outra casa", async () => {
  const [eu, colega] = [await A.barbeiro("Operador"), await A.barbeiro("Colega")];
  const data = diaUtil(40);
  const base = { barbearia_id: A.id, servico_id: A.servico, data, preco_centavos: 1, duracao_min: 30 };
  const deB = await B.barbeiro("De B");
  const daCasaB = certo(await B.dona.from("agendamentos").insert({
    ...base, barbearia_id: B.id, servico_id: B.servico, barbeiro_id: deB,
    horario: "09:00", cliente_nome: "De B" }).select("id").single()).id;
  const clienteDeB = certo(await B.dona.rpc("salvar_cliente", { p_telefone: "11955554444", p_nome: "Cliente De B" })).id;
  const produtoDeB = certo(await B.dona.from("produtos")
    .insert({ barbearia_id: B.id, nome: "Cera", unidades: 5, preco_centavos: 1000, tipo: "mercearia" }).select("id").single()).id;

  const quem = email("operador");
  const { convite } = await convidar(A, quem, eu);
  certo(await cadastrar(quem, { convite_barbeiro: convite.codigo }));

  // O cabeçalho aponta para outro lugar: o banco ignora, e a casa é só a A.
  for (const perfil of [undefined, colega, deB, B.id, "lixo"]) {
    const c = await entrar(quem, perfil);
    const acesso = certo(await c.rpc("meu_acesso"));
    assert.equal(acesso.barbeiro.id, eu);
    for (const tabela of ["agendamentos", "barbeiros", "clientes", "servicos", "produtos", "vendas", "folgas"]) {
      const linhas = certo(await c.from(tabela).select("barbearia_id"));
      assert.ok(linhas.every((l) => l.barbearia_id === A.id), tabela);
    }
    for (const t of ["barbearias", "assinaturas_push"]) {
      assert.deepEqual(certo(await c.from(t).select("*")), [], t);
    }
    assert.ok((await c.from("convites_barbeiro").select("id")).error);
    assert.ok((await c.from("pedidos").select("id")).error);
    assert.deepEqual(certo(await c.rpc("minha_assinatura")), []);
  }
  const c = await entrar(quem);

  // ---- operação: agenda do colega ----
  const marcar = (extra) => c.from("agendamentos").insert({ ...base, horario: "10:00", cliente_nome: "X", barbeiro_id: colega, ...extra }).select("id").single();
  const doColega = certo(await marcar({})).id;
  assert.equal(certo(await c.from("agendamentos").update({ estado: "confirmado" }).eq("id", doColega).select("id")).length, 1);
  assert.equal(certo(await c.from("agendamentos").update({ barbeiro_id: eu }).eq("id", doColega).select("id")).length, 1);
  assert.equal(certo(await c.rpc("motivo_para_nao_marcar", { p_barbeiro: colega, p_data: data, p_horario: "11:00", p_duracao: 30 })), null);

  // ---- operação: estoque, comanda e registro manual ----
  const produto = certo(await c.from("produtos")
    .insert({ barbearia_id: A.id, nome: `Oleo ${randomUUID().slice(0, 4)}`, unidades: 10, preco_centavos: 2000, tipo: "mercearia" })
    .select("id").single()).id;
  certo(await c.from("produtos").update({ unidades: 8 }).eq("id", produto).select("id").single());
  const unidades = async () => certo(await A.dona.from("produtos").select("unidades").eq("id", produto).single()).unidades;
  assert.equal(certo(await c.rpc("ajustar_comanda", {
    p_agendamento_id: doColega, p_mudancas: [{ produto_id: produto, quantidade: 1 }] })).ok, true);
  assert.equal(await unidades(), 7);
  assert.equal(certo(await c.rpc("excluir_agendamento", { p_id: doColega })).ok, true);
  assert.equal(await unidades(), 8);

  const ontem = somar(-1);
  assert.equal(certo(await c.rpc("registrar_dia_manual", {
    p_data: ontem, p_barbeiro_id: colega,
    p_servicos: [{ id: A.servico, quantidade: 3 }], p_produtos: [{ id: produto, quantidade: 2 }] })).ok, true);
  const lido = { p_data: ontem, p_barbeiro_id: colega };
  const pelaDona = certo(await A.dona.rpc("registro_manual_do_dia", lido));
  assert.deepEqual(pelaDona, { servicos: { [A.servico]: 3 }, produtos: { [produto]: 2 } });
  assert.deepEqual(certo(await c.rpc("registro_manual_do_dia", lido)), pelaDona);

  // O dashboard é o mesmo para os dois.
  const periodo = { p_inicio: somar(-30), p_fim: somar(0) };
  assert.deepEqual(certo(await c.rpc("resumo_dashboard", periodo)), certo(await A.dona.rpc("resumo_dashboard", periodo)));

  // Link de agendamento para mandar ao cliente.
  assert.equal((await c.from("convites_agendamento").insert({ barbearia_id: A.id, apelido: "BALCAO" }).select("id").single()).error, null);

  // ---- outra casa: nada ----
  assert.deepEqual(certo(await c.from("agendamentos").update({ estado: "cancelado" }).eq("id", daCasaB).select("id")), []);
  assert.equal(certo(await c.rpc("excluir_agendamento", { p_id: daCasaB })).ok, false);
  assert.equal(certo(await c.rpc("ajustar_comanda", { p_agendamento_id: daCasaB, p_mudancas: [] })).ok, false);
  assert.equal(certo(await c.rpc("fixar_horario", { p_agendamento: daCasaB, p_intervalo: 1 })).ok, false);
  assert.deepEqual(certo(await c.from("clientes").select("id").eq("id", clienteDeB)), []);
  assert.deepEqual(certo(await c.from("produtos").update({ unidades: 0 }).eq("id", produtoDeB).select("id")), []);
  assert.deepEqual(certo(await c.from("produtos").delete().eq("id", produtoDeB).select("id")), []);
  assert.ok((await marcar({ barbearia_id: B.id })).error);
  assert.ok((await marcar({ servico_id: B.servico })).error);
  assert.ok((await marcar({ barbeiro_id: deB })).error);
  assert.equal(certo(await c.rpc("registrar_dia_manual", {
    p_data: ontem, p_barbeiro_id: deB, p_servicos: [{ id: B.servico, quantidade: 1 }] })).ok, false);
  assert.ok((await c.from("produtos").insert({ barbearia_id: B.id, nome: "Y", unidades: 1, preco_centavos: 1, tipo: "mercearia" })).error);

  // ---- gestão: nada ----
  assert.ok((await c.from("servicos").insert({ barbearia_id: A.id, nome: "Y", duracao_min: 30 })).error);
  assert.deepEqual(certo(await c.from("servicos").update({ preco_centavos: 1 }).eq("id", A.servico).select("id")), []);
  assert.deepEqual(certo(await c.from("servicos").delete().eq("id", A.servico).select("id")), []);
  assert.ok((await c.from("folgas").insert({ barbearia_id: A.id, data })).error);
  assert.ok((await c.from("barbeiros").insert({ barbearia_id: A.id, nome: "Z", telefone: "11" })).error);
  for (const id of [eu, colega]) {
    assert.deepEqual(certo(await c.from("barbeiros").update({ ativo: false }).eq("id", id).select("id")), []);
    assert.deepEqual(certo(await c.from("barbeiros").delete().eq("id", id).select("id")), []);
  }
  assert.deepEqual(certo(await c.from("configuracao_agenda").update({ abre: "01:00" }).eq("barbearia_id", A.id).select()), []);
  assert.ok((await c.rpc("convidar_barbeiro", { p_email: email("z") })).error);
  assert.ok((await c.rpc("convites_da_equipe")).error);
  assert.ok((await c.rpc("vincular_barbeiro", { p_codigo: "x", p_user: null, p_email: "x", p_nome: "x", p_telefone: "x" })).error);
  assert.ok((await c.rpc("admin_barbearias")).error);

  // A folga do colega: vê, e não muda.
  const folga = certo(await A.dona.from("bloqueios_barbeiro")
    .insert({ barbearia_id: A.id, barbeiro_id: colega, tipo: "folga", inicio: data, fim: data }).select("id").single()).id;
  assert.equal(certo(await c.from("bloqueios_barbeiro").select("id").eq("id", folga)).length, 1);
  assert.deepEqual(certo(await c.from("bloqueios_barbeiro").delete().eq("id", folga).select("id")), []);
  assert.ok((await c.from("bloqueios_barbeiro").insert({ barbearia_id: A.id, barbeiro_id: colega, tipo: "folga", inicio: data, fim: data })).error);

  // A dona não dá acesso escrevendo a coluna à mão.
  const uid = certo(await c.auth.getUser()).user.id;
  certo(await A.dona.from("barbeiros").update({ user_id: uid }).eq("id", colega));
  assert.equal(certo(await raiz.from("barbeiros").select("user_id").eq("id", colega).single()).user_id, null);

  // Saiu da equipe: o acesso acaba na hora, com a sessão ainda aberta.
  certo(await A.dona.from("barbeiros").update({ ativo: false }).eq("id", eu));
  assert.equal(certo(await c.rpc("meu_acesso")).papel, "nenhum");
  assert.deepEqual(certo(await c.from("agendamentos").select("id")), []);

  // Voltou, com convite novo: é a mesma linha.
  const volta = (await convidar(A, quem)).convite;
  assert.equal(certo(await c.rpc("aceitar_convite_barbeiro", { p_codigo: volta.codigo })), eu);
});

test("folga e horário do barbeiro valem na página pública, e não cancelam ninguém", async () => {
  const [eu, colega] = [await A.barbeiro("Folguista"), await A.barbeiro("Plantonista")];
  const quem = email("folga");
  certo(await cadastrar(quem, { convite_barbeiro: (await convidar(A, quem, eu)).convite.codigo }));
  const c = await entrar(quem);
  const data = diaUtil(20);
  const marcar = async (barbeiro, horario, d = data) =>
    certo(await anonimo().rpc("criar_agendamento_publico", {
      p_slug: A.slug, p_cliente_nome: "Cliente Publico", p_barbeiro_id: barbeiro, p_servico_id: A.servico,
      p_data: d, p_horario: horario, p_cliente_telefone: "11944443333" }));

  assert.equal((await marcar(eu, "10:00")).ok, true);
  const confirmado = certo(await c.from("agendamentos").select("id, estado").eq("data", data).eq("barbeiro_id", eu));
  assert.equal(confirmado.length, 1);

  const bloqueio = (extra) => c.from("bloqueios_barbeiro")
    .insert({ barbearia_id: A.id, barbeiro_id: eu, tipo: "bloqueio", inicio: data, fim: data, ...extra }).select("id").single();
  const pausa = certo(await bloqueio({ hora_inicio: "14:00", hora_fim: "15:00" })).id;
  assert.equal((await marcar(eu, "14:30")).ok, false);
  assert.equal((await marcar(eu, "13:45")).ok, false);
  assert.equal((await marcar(eu, "13:30")).ok, true);
  assert.equal((await marcar(eu, "15:00")).ok, true);
  certo(await c.from("bloqueios_barbeiro").delete().eq("id", pausa));

  certo(await bloqueio({ tipo: "folga" }));
  assert.equal((await marcar(eu, "16:00")).ok, false);
  assert.equal((await marcar(colega, "16:00")).ok, true, "o colega continua atendendo");
  assert.deepEqual(certo(await c.from("agendamentos").select("id, estado").eq("id", confirmado[0].id)), confirmado);

  const publica = certo(await anonimo().rpc("agenda_publica", { p_slug: A.slug, p_data: data }));
  assert.ok(publica.ocupados.some((o) => o.barbeiroId === eu && o.duracaoMin === 1440));
  assert.equal(certo(await A.dona.from("bloqueios_barbeiro").select("id").eq("barbeiro_id", eu)).length, 1);

  // Horário próprio.
  const outro = diaUtil(25);
  certo(await c.from("horarios_barbeiro").insert({
    barbeiro_id: eu, barbearia_id: A.id, dias_atendimento: [1, 2, 3, 4, 5, 6], abre: "13:00", fecha: "18:00" }));
  assert.equal((await marcar(eu, "09:00", outro)).ok, false);
  assert.equal((await marcar(eu, "13:00", outro)).ok, true);
  assert.equal((await marcar(colega, "09:00", outro)).ok, true);
  assert.equal(certo(await c.rpc("motivo_para_nao_marcar", {
    p_barbeiro: eu, p_data: outro, p_horario: "09:00", p_duracao: 30 })), "horario");
});

test("perfil: campos próprios e foto só na pasta dele", async () => {
  const [eu, colega] = [await A.barbeiro("Fotografado"), await A.barbeiro("Sem Foto")];
  const quem = email("foto");
  certo(await cadastrar(quem, { convite_barbeiro: (await convidar(A, quem, eu)).convite.codigo }));
  const c = await entrar(quem);
  certo(await c.rpc("salvar_meu_perfil", { p_nome: "Novo Nome", p_telefone: "(11) 90000-0000", p_instagram: "@Joao.Silva" }));
  const linha = certo(await A.dona.from("barbeiros").select("nome, instagram, ativo").eq("id", eu).single());
  assert.deepEqual(linha, { nome: "Novo Nome", instagram: "joao.silva", ativo: true });
  assert.ok((await c.rpc("salvar_meu_perfil", { p_nome: "X", p_telefone: "1", p_instagram: "" })).error);

  const imagem = new Blob([new Uint8Array([1, 2, 3])], { type: "image/webp" });
  const caminho = `${eu}/${randomUUID()}.webp`;
  certo(await c.storage.from("barbeiros").upload(caminho, imagem));
  assert.equal((await fetch(`${URL_}/storage/v1/object/public/barbeiros/${caminho}`)).status, 200);
  assert.ok((await c.storage.from("barbeiros").upload(`${colega}/${randomUUID()}.webp`, imagem)).error);
  assert.ok((await c.storage.from("barbeiros").upload(`${eu}/${randomUUID()}.webp`, new Blob(["x"], { type: "text/html" }))).error);
  assert.ok((await c.rpc("salvar_minha_foto", { p_foto: `${colega}/${randomUUID()}.webp` })).error);
  certo(await c.rpc("salvar_minha_foto", { p_foto: caminho }));
  const publica = certo(await anonimo().rpc("agenda_publica", { p_slug: A.slug, p_data: diaUtil(5) }));
  assert.equal(publica.barbeiros.find((b) => b.id === eu).foto, caminho);
  assert.equal(certo(await c.rpc("salvar_minha_foto", { p_foto: null })), caminho);
  assert.equal(certo(await c.storage.from("barbeiros").remove([caminho])).length, 1);
});

test("a barbearia continua gerindo quem tem e quem não tem conta, e a loja lança", async () => {
  const [com, sem] = [await A.barbeiro("Com Conta"), await A.barbeiro("Sem Conta")];
  const quem = email("com");
  certo(await cadastrar(quem, { convite_barbeiro: (await convidar(A, quem, com)).convite.codigo }));
  const c = await entrar(quem);
  const produto = certo(await A.dona.from("produtos")
    .insert({ barbearia_id: A.id, nome: `Pomada ${randomUUID().slice(0, 4)}`, unidades: 10, preco_centavos: 2500, tipo: "mercearia" })
    .select("id").single()).id;
  const data = diaUtil(60);
  for (const id of [com, sem]) {
    const ag = certo(await A.dona.from("agendamentos").insert({
      barbearia_id: A.id, barbeiro_id: id, servico_id: A.servico, cliente_nome: "Balcao",
      data, horario: "11:00", preco_centavos: 4000, duracao_min: 30 }).select("id").single()).id;
    // A loja, com a sessão do barbeiro aberta.
    assert.equal(certo(await c.rpc("confirmar_carrinho_loja", {
      p_slug: A.slug, p_itens: [{ produto_id: produto, quantidade: 1 }], p_agendamento_id: ag })).ok, true);
    const visto = certo(await c.from("vendas").select("id, itens_venda(nome)").eq("agendamento_id", ag));
    assert.equal(visto.length, 1);
    if (id === com) {
      assert.equal(certo(await c.rpc("excluir_agendamento", { p_id: ag })).unidadesDevolvidas, 1);
    } else {
      certo(await A.dona.from("agendamentos").update({ estado: "concluido" }).eq("id", ag));
    }
  }
  assert.equal(certo(await A.dona.from("produtos").select("unidades").eq("id", produto).single()).unidades, 9);
});
