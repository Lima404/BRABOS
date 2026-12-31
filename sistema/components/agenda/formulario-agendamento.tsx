"use client";

import { useRef, useState, useSyncExternalStore } from "react";

import type { DadosAgendamento } from "@/app/(sistema)/agenda/acoes";
import { Alerta } from "@/components/ui/alerta";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Campo, Opcao } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import {
  Select,
  SelectConteudo,
  SelectGatilho,
  SelectItem,
  SelectValor,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  horariosDaGrade,
  horariosLivresDaGrade,
  jaPassou,
  noPassoDaAgenda,
  passoDaAgenda,
} from "@/lib/agenda/horarios";
import {
  CLASSES_SERVICO,
  descricaoDoPasso,
  type Agendamento,
  type ConfiguracaoAgenda,
  type Servico,
} from "@/lib/agenda/tipos";
import type { Barbeiro } from "@/lib/barbearia/tipos";
import {
  mesmoNome,
  telefoneCompleto,
  temNomeESobrenome,
  type ClienteDoTelefone,
} from "@/lib/clientes/tipos";
import {
  agoraNaBarbearia,
  diaComSemana,
  digitosDoTelefone,
  duracaoPorExtenso,
  ehHoje,
  mascararTelefone,
  moeda,
  sanitizarNome,
  sanitizarTextoLivre,
} from "@/lib/formato";
import { cn } from "@/lib/utils";

/**
 * O botão de salvar mora no rodapé do modal, fora deste `<form>`, e se liga a
 * ele por `form={ID_FORMULARIO_AGENDAMENTO}`. Se mudar aqui, muda lá.
 */
export const ID_FORMULARIO_AGENDAMENTO = "formulario-agendamento";

/**
 * O valor da opção "Selecione um barbeiro".
 *
 * Não é `""`: o Radix usa a string vazia internamente para dizer "nada
 * escolhido", e um `SelectItem value=""` estoura. Então a opção padrão tem
 * um valor próprio, e o formulário o traduz de volta para `""` — que é o
 * que as validações já chamam de "não escolheu".
 *
 * Fica fora do componente para o diálogo e a tela pública não precisarem
 * conhecê-lo: lá fora, nada escolhido continua sendo `""`.
 */
const SEM_BARBEIRO = "sem-barbeiro";
/** Idem para o serviço. */
const SEM_SERVICO = "sem-servico";

/**
 * O relógio da barbearia, seguro para hidratação.
 *
 * `useSyncExternalStore` e não `useState` + efeito: no SERVIDOR devolve
 * `null`, porque ali não existe hora que o navegador vá repetir um instante
 * depois — ler o relógio direto no render é o erro de hidratação que já
 * derrubou o seletor de barbeiro desta mesma tela. No navegador devolve
 * HH:MM e reavisa a cada meio minuto, para que 15:30 saia da lista sozinho
 * quando dá 15:30 com a tela aberta.
 */
function useRelogioDaBarbearia(): string | null {
  return useSyncExternalStore(
    (aoMudar) => {
      const id = setInterval(aoMudar, 30_000);
      return () => clearInterval(id);
    },
    () => agoraNaBarbearia(),
    () => null,
  );
}

/** Onde está a busca do cliente pelo telefone. */
type EstadoDoCadastro = { estado: "ocioso" } | { estado: "buscando" } | ClienteDoTelefone;

function minutosDe(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + (m || 0);
}

function hhmmDe(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Coluna da esquerda do modal — campos do agendamento.
 *
 * Estado controlado pelo diálogo pai para a linha do tempo acompanhar data,
 * horário e duração do serviço em tempo real.
 */
export function FormularioAgendamento({
  clienteNome,
  aoMudarClienteNome,
  clienteTelefone,
  aoMudarClienteTelefone,
  telefoneObrigatorio = true,
  buscarCliente,
  nomeDoCadastro,
  publico = false,
  barbeiroId,
  aoMudarBarbeiroId,
  barbeiros,
  equipeFalhou,
  servicoId,
  aoMudarServicoId,
  data,
  aoMudarData,
  horario,
  aoMudarHorario,
  observacao,
  aoMudarObservacao,
  servicos,
  configuracao,
  ocupacao,
  diaFechado: casaFechada = false,
  barbeiroNaoAtende = false,
  erro,
  aoSalvar,
}: {
  clienteNome: string;
  aoMudarClienteNome: (v: string) => void;
  /** Com máscara, do jeito que a pessoa digitou. */
  clienteTelefone: string;
  aoMudarClienteTelefone: (v: string) => void;
  /**
   * Verdadeiro só na página pública de agendamento: ali o telefone é o
   * cadastro do cliente e o canal da barbearia com ele.
   *
   * Na agenda da barbearia é falso desde 12/11/2026 (pedido do Gabriel):
   * o barbeiro marca o avulso que chegou na porta ou ligou, e nem sempre
   * tem o número. Sem telefone, o agendamento guarda só o nome (migração
   * 0047), como os antigos de antes da 0037.
   */
  telefoneObrigatorio?: boolean;
  /**
   * Procura o cliente assim que o telefone fica completo (0042). Achou: o
   * nome aparece sozinho. Sem esta função o formulário pede o nome como
   * antes.
   */
  buscarCliente?: (telefone: string) => Promise<ClienteDoTelefone>;
  /**
   * Agenda interna, ao EDITAR: o nome no cadastro do dono do telefone.
   * É com ele que o formulário compara o nome digitado para oferecer
   * "corrigir o cadastro" — sem precisar buscar de novo o que já veio.
   */
  nomeDoCadastro?: string;
  /**
   * A tela do link (`/agendar`), aberta sem sessão. Muda três coisas:
   * o nome achado vem resumido e fica só para leitura (quem digita pode
   * ser qualquer um, e o cadastro não muda por aqui); dá para marcar para
   * outra pessoa; e quem digita o nome escreve nome e sobrenome.
   */
  publico?: boolean;
  barbeiroId: string;
  aoMudarBarbeiroId: (v: string) => void;
  barbeiros: Barbeiro[];
  /** A leitura da equipe falhou — diferente de "não tem equipe". */
  equipeFalhou?: boolean;
  servicoId: string;
  aoMudarServicoId: (v: string) => void;
  data: string;
  aoMudarData: (v: string) => void;
  horario: string;
  aoMudarHorario: (v: string) => void;
  observacao: string;
  aoMudarObservacao: (v: string) => void;
  servicos: Servico[];
  /** Expediente e grade: é o que decide quais horários existem no dia. */
  configuracao: ConfiguracaoAgenda;
  /**
   * O que o barbeiro escolhido já tem marcado. Quem chama já filtra por
   * barbeiro e já tira o próprio agendamento quando está editando — e é a
   * mesma lista que desenha os blocos na faixa do dia, para a lista e a
   * faixa nunca discordarem sobre o que está livre.
   */
  ocupacao: Agendamento[];
  /**
   * Só a página pública usa: a barbearia não abre na data escolhida. O aviso
   * ocupa o LUGAR dos horários — oferecer a lista e recusar no fim fazia o
   * cliente preencher tudo à toa.
   */
  diaFechado?: boolean;
  /** O dia abre, mas não para o barbeiro escolhido (0052). */
  barbeiroNaoAtende?: boolean;
  erro: string | null;
  aoSalvar: (dados: DadosAgendamento) => void;
}) {
  const escolhido = servicos.find((s) => s.id === servicoId);
  const fim =
    horario && escolhido
      ? hhmmDe(minutosDe(horario) + escolhido.duracaoMin)
      : "";

  const passoMin = passoDaAgenda(configuracao);
  const diaFechado = casaFechada || barbeiroNaoAtende;

  /**
   * Os horários que este dia oferece — não um campo de hora livre.
   *
   * O `step` do `<input type="time">` não segura o seletor nativo: o
   * calendário do navegador continuava listando minuto a minuto (03, 04,
   * 05…), e a pessoa escolhia 13:05 num sistema que marca de 15 em 15.
   * Depois levava a recusa. Oferecer só o que vale é mais curto de usar do
   * que digitar e ser corrigido.
   *
   * A duração corta o fim da lista: com 1h de serviço numa loja que fecha
   * às 19h, o último começo é 18:00.
   */
  const duracao = escolhido?.duracaoMin ?? 30;

  /**
   * Piso do dia. A ordem do `&&` importa: no servidor `relogio` é `null` e
   * `ehHoje` nem chega a ser chamado — nada de data lida no render de lá.
   */
  const relogio = useRelogioDaBarbearia();
  const agora = relogio !== null && ehHoje(data) ? relogio : null;

  /** O que o DIA oferece — sem olhar o relógio nem quem já está marcado. */
  const daGrade = horariosDaGrade(configuracao, duracao);

  /** O que ainda está por vir hoje. Igual a `daGrade` nos outros dias. */
  const aindaPorVir = daGrade.filter((h) => !jaPassou(h, agora));

  /** O que sobra depois de tirar o passado e o ocupado — é o que a lista mostra. */
  const horarios = horariosLivresDaGrade({
    configuracao,
    duracaoMin: duracao,
    data,
    barbeiroId,
    agendamentos: ocupacao,
    agora,
  });

  /**
   * Um horário já marcado pode estar FORA da grade de hoje — a barbearia
   * trocou de 15 para 30 e o cliente das 09:45 continua lá. Ele entra na
   * lista mesmo assim, marcado: sumir com o valor do campo ao abrir a
   * edição trocaria o horário de alguém sem ninguém pedir.
   */
  const forasteiro = Boolean(horario) && !horarios.includes(horario);
  const opcoes = forasteiro ? [horario, ...horarios] : horarios;

  // Duas razões diferentes para um horário estar fora da lista, e a etiqueta
  // não pode chutar: ou ele não bate com a grade (a barbearia trocou de 15
  // para 30 depois de marcar), ou ele bate mas o serviço escolhido agora não
  // termina antes de fechar. Dizer "fora da grade" no segundo caso mandaria
  // a pessoa mexer na configuração à toa.
  const etiquetaDoForasteiro = !horario
    ? ""
    : !noPassoDaAgenda(horario, configuracao)
      ? "· fora da grade"
      : jaPassou(horario, agora)
        ? "· já passou"
        : daGrade.includes(horario)
          ? "· ocupado"
          : "· não cabe no dia";

  // ============================================================
  // O CLIENTE PELO TELEFONE (0042)
  // ============================================================
  //
  // O telefone é o primeiro campo: é ele que identifica o cliente. Quando
  // fica completo, o formulário pergunta ao banco e, achando, preenche o
  // nome sozinho.
  //
  // A busca sai do EVENTO de digitar, não de um efeito: é a resposta a um
  // gesto, e um efeito que escreve no estado do pai a cada render é a
  // origem dos laços que este projeto já teve. `ultimaBusca` descarta a
  // resposta de um número que a pessoa já trocou enquanto esperava.
  // Ao editar, o cadastro já veio com o agendamento: nasce "achou".
  const [cadastro, setCadastro] = useState<EstadoDoCadastro>(() =>
    nomeDoCadastro ? { estado: "achou", nome: nomeDoCadastro } : { estado: "ocioso" },
  );
  const [paraOutraPessoa, setParaOutraPessoa] = useState(false);
  const [tocouNoNome, setTocouNoNome] = useState(false);
  const [corrigirCadastro, setCorrigirCadastro] = useState(false);
  const ultimaBusca = useRef("");
  /** O nome que a BUSCA escreveu — e que some se o telefone mudar. */
  const nomeAutomatico = useRef<string | null>(null);

  const achou = cadastro.estado === "achou";
  /** Tela pública com o cliente achado, marcando para ele mesmo. */
  const nomeTravado = publico && achou && !paraOutraPessoa;

  /**
   * Agenda interna: o nome digitado não é o do cadastro. Pode ser outra
   * pessoa (o filho, o avulso no número do barbeiro) ou um nome errado no
   * cadastro — e só a barbearia sabe qual. A caixa pergunta; desmarcada é
   * outra pessoa, porque é o que não estraga o cadastro de ninguém.
   */
  const nomeDiferente =
    !publico &&
    cadastro.estado === "achou" &&
    clienteNome.trim().length > 0 &&
    !mesmoNome(clienteNome, cadastro.nome);

  function esquecerCadastro() {
    setCadastro({ estado: "ocioso" });
    setParaOutraPessoa(false);
    setCorrigirCadastro(false);
    // Só apaga o que a busca escreveu. O que a pessoa digitou é dela.
    if (nomeAutomatico.current !== null && clienteNome === nomeAutomatico.current) {
      aoMudarClienteNome("");
    }
    nomeAutomatico.current = null;
  }

  async function mudarTelefone(bruto: string) {
    const mascarado = mascararTelefone(bruto);
    aoMudarClienteTelefone(mascarado);
    if (!buscarCliente) return;

    const digitos = digitosDoTelefone(mascarado);
    if (!telefoneCompleto(digitos)) {
      if (ultimaBusca.current) {
        ultimaBusca.current = "";
        esquecerCadastro();
      }
      return;
    }
    if (digitos === ultimaBusca.current) return;

    ultimaBusca.current = digitos;
    esquecerCadastro();
    setCadastro({ estado: "buscando" });

    let resposta: ClienteDoTelefone;
    try {
      resposta = await buscarCliente(digitos);
    } catch (causa) {
      console.error("[BARBOS] a busca do cliente não completou:", causa);
      resposta = { estado: "falhou" };
    }
    if (ultimaBusca.current !== digitos) return;

    setCadastro(resposta);
    if (resposta.estado === "achou") {
      nomeAutomatico.current = resposta.nome;
      aoMudarClienteNome(resposta.nome);
    }
  }

  /** Quem digita o nome na tela pública escreve nome e sobrenome. */
  const pedeSobrenome = publico && !nomeTravado;
  const erroDoNome =
    pedeSobrenome && tocouNoNome && clienteNome.trim() && !temNomeESobrenome(clienteNome)
      ? "Escreva nome e sobrenome."
      : undefined;

  /** O que a busca está dizendo, para quem vê e para o leitor de tela. */
  const recadoDaBusca =
    cadastro.estado === "buscando"
      ? publico
        ? "Procurando seu cadastro…"
        : "Procurando o cliente pelo telefone…"
      : cadastro.estado === "achou"
        ? publico
          ? "Você já marcou aqui antes. Se o horário for para outra pessoa, toque no botão abaixo."
          : nomeDiferente
            ? corrigirCadastro
              ? `O cadastro deixa de se chamar ${cadastro.nome} e passa a usar este nome.`
              : `Outra pessoa neste horário. O cadastro continua como ${cadastro.nome}.`
            : "Cliente já cadastrado."
        : cadastro.estado === "novo"
          ? publico
            ? "Primeira vez aqui? Escreva nome e sobrenome."
            : "Cliente novo: ele fica cadastrado com este telefone."
          : publico
            ? buscarCliente && cadastro.estado === "ocioso"
              ? "Digite o telefone primeiro: se você já marcou aqui, o nome aparece sozinho."
              : "Escreva nome e sobrenome."
            : undefined;

  function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    aoSalvar({
      // Cliente achado marcando para si: o nome vai vazio e o banco usa o
      // do cadastro. Na tela pública o que aparece é só o resumo.
      clienteNome: nomeTravado ? "" : clienteNome,
      clienteTelefone,
      clienteCadastrado: achou,
      corrigirCadastro: nomeDiferente && corrigirCadastro,
      barbeiroId,
      servicoId,
      data,
      horario,
      observacao: observacao.trim() || undefined,
    });
  }

  return (
    <form
      id={ID_FORMULARIO_AGENDAMENTO}
      onSubmit={enviar}
      className="flex flex-col gap-5"
    >
      {/* O telefone vem PRIMEIRO: é ele que identifica o cliente (0042).
          Na página pública é obrigatório: sem número a barbearia não tem
          como avisar atraso nem falar com quem não apareceu. Na agenda da
          barbearia é opcional (0047), e a ajuda diz o que se ganha com
          ele. Nos dois casos a ajuda diz PARA QUÊ — pedir telefone sem
          dizer o motivo é o jeito mais rápido de receber número inventado. */}
      <Campo
        id="agendamento-telefone"
        rotulo="Telefone"
        opcional={!telefoneObrigatorio}
        ajuda={
          publico
            ? "Com DDD. É por ele que a barbearia fala com você."
            : telefoneObrigatorio
              ? "Com DDD. É por aqui que a barbearia fala com o cliente."
              : "Com DDD. Com o número, o cliente fica cadastrado e da próxima vez o nome aparece sozinho."
        }
      >
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={clienteTelefone}
          onChange={(e) => void mudarTelefone(e.target.value)}
          placeholder="(11) 98765-4321"
          maxLength={15}
          required={telefoneObrigatorio}
          autoFocus
        />
      </Campo>

      {/* O leitor de tela ouve a resposta da busca; quem vê lê na ajuda
          do nome, logo abaixo. */}
      <p role="status" className="sr-only">
        {cadastro.estado === "ocioso" ? "" : recadoDaBusca}
      </p>

      {nomeTravado && cadastro.estado === "achou" ? (
        <div className="flex flex-col gap-2">
          {/* Só leitura, e resumido: a tela pública não troca o nome de
              ninguém, e não entrega o nome inteiro a quem testa números. */}
          <Campo id="agendamento-cliente" rotulo="Nome" ajuda={recadoDaBusca}>
            <Input
              value={cadastro.nome}
              readOnly
              className="border-dashed bg-secondary/30"
            />
          </Campo>
          {/* Âmbar a pedido do Gabriel (10/11/2026), mesmo com o
              "Confirmar horário" também âmbar na tela. */}
          <Button
            type="button"
            className="self-start"
            onClick={() => {
              setParaOutraPessoa(true);
              setTocouNoNome(false);
              aoMudarClienteNome("");
            }}
          >
            Marcar para outra pessoa
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <Campo
            id="agendamento-cliente"
            rotulo={
              publico
                ? paraOutraPessoa
                  ? "Nome de quem vai ser atendido"
                  : "Nome e sobrenome"
                : "Cliente"
            }
            // Com o erro na tela, a ajuda sai: as duas diriam a mesma coisa.
            ajuda={
              erroDoNome
                ? undefined
                : paraOutraPessoa
                  ? "Nome e sobrenome. O horário fica no seu telefone."
                  : recadoDaBusca
            }
            erro={erroDoNome}
          >
            <Input
              value={clienteNome}
              onChange={(e) => aoMudarClienteNome(sanitizarNome(e.target.value))}
              onBlur={() => setTocouNoNome(true)}
              placeholder={publico ? "Ex.: JOAO SILVA" : "Nome do cliente"}
              maxLength={publico ? 60 : 80}
              autoComplete={publico ? "name" : "off"}
              required
              autoFocus={paraOutraPessoa}
            />
          </Campo>
          {nomeDiferente && cadastro.estado === "achou" ? (
            /* Checkbox e não chave: a escolha vale no "Salvar", não na
               hora do toque (regra do projeto). */
            <Opcao
              htmlFor="agendamento-corrigir-cadastro"
              rotulo="Corrigir o nome no cadastro"
              ajuda={`Marque só se ${cadastro.nome} estava escrito errado: o nome muda em todos os horários dele.`}
              controle={
                <Checkbox
                  id="agendamento-corrigir-cadastro"
                  checked={corrigirCadastro}
                  onCheckedChange={(marcado) => setCorrigirCadastro(marcado === true)}
                />
              }
            />
          ) : null}
          {paraOutraPessoa ? (
            <Button
              type="button"
              variant="ghost"
              className="self-start"
              onClick={() => {
                setParaOutraPessoa(false);
                aoMudarClienteNome(nomeAutomatico.current ?? "");
              }}
            >
              O horário é para mim
            </Button>
          ) : null}
        </div>
      )}

      <Campo id="agendamento-barbeiro" rotulo="Barbeiro">
        {barbeiros.length === 0 ? (
          /* Duas frases, porque são dois problemas com conserto diferente:
             não ter equipe se resolve cadastrando; não conseguir LER a
             equipe se resolve recarregando. Enquanto era uma frase só, quem
             tinha barbeiro cadastrado era mandado para a tela Barbearia —
             onde eles estavam lá, os dois, olhando de volta. */
          <p className="rounded-lg border border-border bg-secondary/40 px-3 py-3 text-sm text-muted-foreground">
            {equipeFalhou
              ? "Não consegui carregar a equipe. Recarregue a página e tente de novo."
              : "Cadastre um barbeiro em Barbearia antes de marcar horário."}
          </p>
        ) : (
          /* A primeira opção é "Selecione um barbeiro", e ela é o estado
             inicial de propósito: enquanto o campo nascia já no primeiro
             da lista, quem não mexesse nele marcava com um barbeiro que
             não escolheu — e descobria no dia. Escolher não pode ser o
             que acontece quando ninguém escolhe.

             Ela continua na lista depois, e não só como placeholder:
             quem abriu o campo sem querer precisa de um caminho de volta
             que não seja escolher alguém. */
          <Select
            value={barbeiroId || SEM_BARBEIRO}
            onValueChange={(v) =>
              aoMudarBarbeiroId(v === SEM_BARBEIRO ? "" : v)
            }
          >
            <SelectGatilho>
              <SelectValor placeholder="Selecione um barbeiro" />
            </SelectGatilho>
            <SelectConteudo>
              <SelectItem value={SEM_BARBEIRO}>
                <span className="text-muted-foreground">
                  Selecione um barbeiro
                </span>
              </SelectItem>
              {barbeiros.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  <span className="flex min-w-0 items-center gap-2">
                    <Avatar nome={b.nome} foto={b.foto} tamanho="pequeno" />
                    <span className="truncate">{b.nome}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectConteudo>
          </Select>
        )}
      </Campo>

      <Campo id="agendamento-servico" rotulo="Serviço">
        {servicos.length === 0 ? (
          <p className="rounded-lg border border-border bg-secondary/40 px-3 py-3 text-sm text-muted-foreground">
            Cadastre um serviço em Configurar agenda antes de marcar horário.
          </p>
        ) : (
          /* Mesmo desenho do barbeiro, pelo mesmo motivo: nascendo no
             primeiro da lista, quem não mexesse marcava um serviço que
             não escolheu. */
          <Select
            value={servicoId || SEM_SERVICO}
            onValueChange={(v) => aoMudarServicoId(v === SEM_SERVICO ? "" : v)}
          >
            <SelectGatilho>
              <SelectValor placeholder="Selecionar serviço" />
            </SelectGatilho>
            <SelectConteudo>
              <SelectItem value={SEM_SERVICO}>
                <span className="text-muted-foreground">
                  Selecionar serviço
                </span>
              </SelectItem>
              {servicos.map((s) => {
                const c = CLASSES_SERVICO[s.cor];
                return (
                  <SelectItem key={s.id} value={s.id}>
                    {/* Esta linha tambem e o que aparece DENTRO do campo
                        depois de escolhido. Quem encolhe e o nome; o preco
                        e a duracao ficam inteiros, porque sao a informacao
                        que faz escolher. */}
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-2.5 shrink-0 rounded-full",
                          c.pontoBg,
                        )}
                      />
                      <span className="min-w-0 truncate">{s.nome}</span>
                      <span className="shrink-0 whitespace-nowrap text-muted-foreground">
                        · {moeda(s.precoCentavos)} ·{" "}
                        {duracaoPorExtenso(s.duracaoMin)}
                      </span>
                    </span>
                  </SelectItem>
                );
              })}
            </SelectConteudo>
          </Select>
        )}
      </Campo>

      {/* Uma linha como na referência: data + início + fim calculado. */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm leading-none font-medium">
          Data e horário
        </legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <InputData
            id="agendamento-data"
            valor={data}
            aoMudar={aoMudarData}
            aria-label="Data"
            required
          />
          {diaFechado ? (
            <div role="status" className="sm:col-span-2">
              <Alerta
                tom="aviso"
                titulo={casaFechada ? "Fechado nesse dia" : "Sem atendimento nesse dia"}
              >
                {diaComSemana(data)}:{" "}
                {casaFechada
                  ? "a barbearia não abre. Escolha outra data."
                  : "esse barbeiro não atende. Escolha outra data, ou outro barbeiro."}
              </Alerta>
            </div>
          ) : (
            <>
              <Select value={horario || undefined} onValueChange={aoMudarHorario}>
                <SelectGatilho
                  id="agendamento-horario"
                  aria-label="Horário de início"
                >
                  <SelectValor placeholder="Horário" />
                </SelectGatilho>
                <SelectConteudo>
                  {opcoes.map((h) => (
                    <SelectItem key={h} value={h}>
                      <span className="flex min-w-0 items-center gap-2">
                        <span data-numero>{h}</span>
                        {forasteiro && h === horario ? (
                          <span className="shrink-0 text-xs text-muted-foreground">
                            {etiquetaDoForasteiro}
                          </span>
                        ) : null}
                      </span>
                    </SelectItem>
                  ))}
                </SelectConteudo>
              </Select>

              {/* Não é campo: é resultado. Antes era um `input` desabilitado, o
                  que promete edição e nega no mesmo gesto. */}
              <p
                id="agendamento-fim"
                className="flex h-12 items-center rounded-lg border border-dashed border-border bg-secondary/30 px-3 text-base text-muted-foreground"
              >
                <span className="shrink-0 text-sm">até&nbsp;</span>
                <span data-numero className="truncate">
                  {fim || "--:--"}
                </span>
              </p>
            </>
          )}
        </div>
        {diaFechado ? null : daGrade.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhum horário do dia comporta esse serviço inteiro
            {escolhido ? ` (${duracaoPorExtenso(escolhido.duracaoMin)})` : ""}.
            Escolha um serviço mais curto, ou estenda o expediente.
          </p>
        ) : aindaPorVir.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            O expediente de hoje já acabou. Escolha outra data.
          </p>
        ) : horarios.length === 0 ? (
          /* Dia cheio é outra coisa de dia curto, e o conserto é outro:
             aqui não adianta mexer no expediente — é trocar de dia ou de
             barbeiro. */
          <p className="text-sm text-muted-foreground">
            Esse barbeiro está com o resto do dia ocupado. Escolha outra data,
            ou outro barbeiro.
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {escolhido ? (
              <>
                Fim calculado pela duração do serviço (
                <span data-numero>
                  {duracaoPorExtenso(escolhido.duracaoMin)}
                </span>
                ).{" "}
              </>
            ) : null}
            Esta agenda marca {descricaoDoPasso(passoMin)}.
          </p>
        )}
      </fieldset>

      <Campo
        id="agendamento-observacao"
        rotulo="Observação"
        opcional
        ajuda="Recado pra quem for atender — corte, preferência, quem indicou."
      >
        <Textarea
          value={observacao}
          onChange={(e) => aoMudarObservacao(sanitizarTextoLivre(e.target.value))}
          placeholder="Ex.: corta baixo dos lados"
          maxLength={500}
        />
      </Campo>

      {erro ? <Alerta>{erro}</Alerta> : null}
    </form>
  );
}
