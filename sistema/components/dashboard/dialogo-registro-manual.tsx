"use client";

import { useMemo, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Minus, Plus, RefreshCw } from "lucide-react";

import {
  lerRegistroManual,
  salvarRegistroManual,
} from "@/app/(sistema)/dashboard/acoes";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { InputData } from "@/components/ui/input-data";
import { Modal } from "@/components/ui/modal";
import {
  Select,
  SelectConteudo,
  SelectGatilho,
  SelectItem,
  SelectValor,
} from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { buscarConfiguracao } from "@/lib/agenda/api";
import { diaEMes } from "@/lib/agenda/horario-fixo";
import { buscarBarbeiros } from "@/lib/barbearia/api";
import { dadosOuErro } from "@/lib/consulta";
import { useContadorSalvo } from "@/lib/dashboard/contador-salvo";
import {
  DIA_SEM_LANCAMENTO,
  faltaNaPrateleira,
  lancadoMudou,
  limitesDoContador,
  linhasParaSalvar,
  noContador,
  quantidadeDigitada,
  totalDoContador,
  type ItemDoRegistro,
} from "@/lib/dashboard/registro-manual";
import { buscarProdutos } from "@/lib/estoque/api";
import { NOME_DO_TIPO } from "@/lib/estoque/tipos";
import { duracaoPorExtenso, hojeNaBarbearia, moeda } from "@/lib/formato";
import { chaves } from "@/lib/query";
import { cn } from "@/lib/utils";

/**
 * Registro manual do dia.
 *
 * Para a barbearia que não usa agenda: no fim do expediente o dono abre
 * isto, escolhe o dia e o barbeiro, e conta quantos de cada serviço e
 * quantos de cada produto saíram. O dashboard passa a contar aquilo.
 *
 * O CONTADOR FICA SALVO ATÉ LANÇAR (pedido do Gabriel, 19/12/2026): fechar
 * o modal não perde nada, e "Lançar" soma ao dia e zera. O que já entrou
 * aparece escrito na linha ("5 já lançados"), e o − abaixo de zero tira de
 * lá. Ver `lib/dashboard/registro-manual.ts` e `contador-salvo.ts`.
 */
type Aba = "servicos" | "loja";

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "servicos", rotulo: "Serviços" },
  { id: "loja", rotulo: "Loja" },
];

const SEM_BARBEIRO = "balcao";

export function DialogoRegistroManual({
  contaId,
  aberto,
  aoMudarAberto,
}: {
  contaId: string | null;
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
}) {
  const { avisar } = useToast();
  const clienteDeCache = useQueryClient();
  const [salvando, iniciarSalvamento] = useTransition();

  const [aba, setAba] = useState<Aba>("servicos");
  const [dia, setDia] = useState(() => hojeNaBarbearia());
  const [barbeiroId, setBarbeiroId] = useState<string | null>(null);
  const { contagemDe, pendentes: guardadas, contar, zerar } = useContadorSalvo(contaId);
  const contador = contagemDe(dia, barbeiroId);

  const { data: ajustes } = useQuery({
    queryKey: chaves.agenda.configuracao,
    queryFn: buscarConfiguracao,
    enabled: aberto,
  });

  const { data: barbeirosData } = useQuery({
    queryKey: chaves.barbearia.barbeiros,
    queryFn: buscarBarbeiros,
    enabled: aberto,
  });

  const { data: produtosData } = useQuery({
    queryKey: chaves.estoque.produtos,
    queryFn: buscarProdutos,
    enabled: aberto,
  });

  // Contagem que dá para mostrar: serviço, produto e barbeiro ainda existem.
  // Enquanto as listas não chegam, vale o que está guardado.
  const pendentes = guardadas.filter((p) => {
    if (
      p.barbeiroId !== null &&
      barbeirosData &&
      !barbeirosData.some((b) => b.id === p.barbeiroId)
    ) {
      return false;
    }
    if (!ajustes || !produtosData) return true;
    const c = contagemDe(p.dia, p.barbeiroId);
    return (
      ajustes.servicos.some((x) => x.id in c.servicos) ||
      produtosData.some((x) => x.id in c.produtos)
    );
  });

  // Reabrir volta para onde há contagem esperando; sem nenhuma, para hoje.
  // Isto é ajuste de estado DURANTE a renderização, e não um efeito: efeito
  // rodaria depois de um quadro já pintado com a contagem errada.
  const [abertoAntes, setAbertoAntes] = useState(aberto);
  if (aberto !== abertoAntes) {
    setAbertoAntes(aberto);
    if (aberto) {
      setAba("servicos");
      const aqui = pendentes.some(
        (p) => p.dia === dia && p.barbeiroId === barbeiroId,
      );
      if (!aqui) {
        setDia(pendentes[0]?.dia ?? hojeNaBarbearia());
        if (pendentes[0]) setBarbeiroId(pendentes[0].barbeiroId);
      }
    }
  }

  // O dia já lançado. Troca junto com o par (dia, barbeiro) porque é a
  // chave do cache — mudar o barbeiro no seletor busca o dia dele.
  const diaLancado = {
    queryKey: chaves.dashboard.registroManual(dia, barbeiroId),
    // Arrow obrigatória: passar a ação por referência faria o React Query
    // mandar o próprio contexto dele (com um AbortSignal) como argumento,
    // e ação de servidor serializa o que recebe.
    queryFn: () => dadosOuErro(lerRegistroManual(dia, barbeiroId)),
    // Sem internet, falha e diz. O padrão é esperar a conexão voltar, e o
    // botão ficaria em "Lançando…" sem explicar.
    networkMode: "always" as const,
  };
  const {
    data: jaLancado,
    isError: leituraFalhou,
    isFetching: lendoDia,
    refetch: lerDeNovo,
  } = useQuery({ ...diaLancado, enabled: aberto && dia !== "" });

  const dia0 = jaLancado ?? DIA_SEM_LANCAMENTO;

  const barbeiros = useMemo(() => barbeirosData ?? [], [barbeirosData]);

  const servicos = useMemo<ItemDoRegistro[]>(
    () =>
      (ajustes?.servicos ?? [])
        // Desativado no meio do dia continua na lista até ser lançado.
        .filter((s) => s.ativo || s.id in contador.servicos)
        .map((s) => ({
          id: s.id,
          nome: s.nome,
          detalhe: duracaoPorExtenso(s.duracaoMin),
          precoCentavos: s.precoCentavos,
          unidades: null,
        })),
    [ajustes, contador.servicos],
  );

  // Todo produto cadastrado, e não só o da vitrine: o que não está à venda
  // no QR continua saindo no balcão, e é justamente isso que o dono está
  // lançando à mão.
  const produtos = useMemo<ItemDoRegistro[]>(
    () =>
      (produtosData ?? []).map((p) => ({
        id: p.id,
        nome: p.nome,
        detalhe: `${NOME_DO_TIPO[p.tipo]} · ${p.unidades} em estoque`,
        precoCentavos: p.precoCentavos,
        unidades: p.unidades,
      })),
    [produtosData],
  );

  const totalServicos = totalDoContador(
    servicos,
    contador.servicos,
    dia0.servicos,
  );
  const totalProdutos = totalDoContador(
    produtos,
    contador.produtos,
    dia0.produtos,
  );
  const faltas = faltaNaPrateleira(produtos, contador.produtos, dia0.produtos);

  const linhasServicos = linhasParaSalvar(
    servicos,
    contador.servicos,
    dia0.servicos,
  );
  const linhasProdutos = linhasParaSalvar(
    produtos,
    contador.produtos,
    dia0.produtos,
  );

  const semBarbeiro = barbeiroId === null;
  const nada = linhasServicos.length === 0 && linhasProdutos.length === 0;
  // Sem saber o que já foi lançado não dá para somar: ver `lerRegistroManual`.
  const travado = jaLancado === undefined || salvando;

  // Contagem de outro barbeiro ou de outro dia que ninguém lançou. Sem isto
  // ela ficaria esquecida atrás do seletor.
  const outrasPendentes = pendentes.flatMap((p) => {
    if (p.dia === dia && p.barbeiroId === barbeiroId) return [];
    const nome =
      p.barbeiroId === null
        ? "Balcão"
        : barbeiros.find((b) => b.id === p.barbeiroId)?.nome;
    if (!nome) return [];
    return [
      {
        ...p,
        rotulo: p.dia === hojeNaBarbearia() ? nome : `${nome} · ${diaEMes(p.dia)}`,
      },
    ];
  });

  function mudar(grupo: Aba, id: string, quantidade: number) {
    contar(
      dia,
      barbeiroId,
      grupo === "servicos" ? "servicos" : "produtos",
      id,
      quantidade,
    );
  }

  function lancar() {
    iniciarSalvamento(async () => {
      try {
        // Lê o dia de novo antes de somar: outro aparelho pode ter lançado,
        // ou o próprio lançamento pode ter entrado com a resposta perdida na
        // rede. Somar em cima de número velho apaga ou conta em dobro.
        const agora = await clienteDeCache.fetchQuery({
          ...diaLancado,
          staleTime: 0,
        });

        if (
          lancadoMudou(linhasServicos, dia0.servicos, agora.servicos) ||
          lancadoMudou(linhasProdutos, dia0.produtos, agora.produtos)
        ) {
          avisar({
            tom: "aviso",
            titulo: "Esse dia já recebeu outro lançamento",
            descricao:
              "Atualizei o que já foi lançado. Confira antes de lançar de novo, para não contar em dobro.",
          });
          return;
        }

        const resultado = await salvarRegistroManual({
          data: dia,
          barbeiroId,
          servicos: linhasServicos,
          produtos: linhasProdutos,
        });

        if (!resultado.ok) {
          avisar({
            tom: "erro",
            titulo: "Não consegui lançar",
            descricao: resultado.erro,
          });
          return;
        }

        zerar(dia, barbeiroId);

        // O dashboard inteiro muda de número, e o estoque junto. Invalidar e
        // não `router.refresh()`: o React Query já sabe quem depende do quê.
        await Promise.all([
          clienteDeCache.invalidateQueries({ queryKey: chaves.dashboard.todas }),
          clienteDeCache.invalidateQueries({ queryKey: chaves.estoque.todas }),
        ]);

        avisar({
          tom: "sucesso",
          titulo: "Lançado no dashboard",
          descricao: resumoDoLancamento(
            totalServicos.quantidade,
            totalProdutos.quantidade,
          ),
        });

        aoMudarAberto(false);
      } catch (causa) {
        // A requisição não completou. Sem este `catch` o erro subiria da
        // transição para a tela de erro, com o contador escondido atrás.
        console.error("[BARBOS] o lançamento não completou:", causa);
        avisar({
          tom: "erro",
          titulo: "Não consegui lançar",
          descricao:
            "Não consegui falar com o servidor. O contador continua salvo: tente de novo.",
        });
      }
    });
  }

  return (
    <Modal
      aberto={aberto}
      aoMudarAberto={aoMudarAberto}
      tamanho="grande"
      titulo="Registro manual"
      descricao="Quantos de cada serviço e de cada produto saíram no dia."
      classNameCorpo="p-0 overflow-hidden flex flex-col"
      rodape={
        <>
          <div className="mr-auto flex min-w-0 flex-col gap-1">
            <p className="text-sm">
              <span className="text-muted-foreground">A lançar: </span>
              <span className="font-semibold tabular-nums">
                {moeda(totalServicos.centavos + totalProdutos.centavos)}
              </span>
            </p>
            {faltas.length > 0 ? (
              <p className="flex items-start gap-1.5 text-sm text-destructive">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  {faltas[0].nome}: lançou {faltas[0].pedido} e só há{" "}
                  {faltas[0].disponivel} em estoque
                  {faltas.length > 1 ? ` (+${faltas.length - 1})` : ""}.
                </span>
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            size="lg"
            onClick={lancar}
            disabled={travado || nada || faltas.length > 0}
          >
            {salvando ? "Lançando…" : "Lançar no dashboard"}
          </Button>
        </>
      }
    >
      {/* Dia e barbeiro valem para as DUAS abas, então ficam acima delas. */}
      <div className="grid shrink-0 gap-3 border-b border-border p-4 sm:grid-cols-2">
        <Campo rotulo="Dia">
          <InputData
            valor={dia}
            maximo={hojeNaBarbearia()}
            aoMudar={setDia}
            required
          />
        </Campo>

        <Campo
          rotulo="Barbeiro"
          ajuda={
            semBarbeiro
              ? "Balcão só aceita produtos — corte precisa de quem cortou."
              : undefined
          }
        >
          <Select
            value={barbeiroId ?? SEM_BARBEIRO}
            onValueChange={(v) =>
              setBarbeiroId(v === SEM_BARBEIRO ? null : v)
            }
          >
            <SelectGatilho>
              <SelectValor placeholder="Selecione um barbeiro" />
            </SelectGatilho>
            <SelectConteudo>
              <SelectItem value={SEM_BARBEIRO}>
                <span className="text-muted-foreground">
                  Balcão (sem barbeiro)
                </span>
              </SelectItem>
              {/* A lista já vem só com os ativos (repositório de barbeiros). */}
              {barbeiros.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.nome}
                </SelectItem>
              ))}
            </SelectConteudo>
          </Select>
        </Campo>

        {/* Contagem esquecida de ontem reabre aqui: sem o aviso, o corte de
            hoje entraria no dia errado. */}
        {dia !== "" && dia !== hojeNaBarbearia() ? (
          <Alerta
            tom="aviso"
            titulo={`Esta contagem é do dia ${diaEMes(dia)}, não de hoje`}
            className="sm:col-span-2"
            acao={
              <Button
                type="button"
                variant="outline"
                disabled={salvando}
                onClick={() => setDia(hojeNaBarbearia())}
              >
                Ir para hoje
              </Button>
            }
          >
            O que você contar aqui entra nesse dia.
          </Alerta>
        ) : null}

        {outrasPendentes.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <p className="text-sm text-muted-foreground">Falta lançar:</p>
            {outrasPendentes.map((p) => (
              <Button
                key={`${p.dia}|${p.barbeiroId}`}
                type="button"
                variant="outline"
                disabled={salvando}
                onClick={() => {
                  setDia(p.dia);
                  setBarbeiroId(p.barbeiroId);
                }}
              >
                {p.rotulo}
              </Button>
            ))}
          </div>
        ) : null}

        {leituraFalhou && jaLancado === undefined ? (
          <Alerta
            titulo="Não consegui ler esse dia"
            className="sm:col-span-2"
            acao={
              <Button
                type="button"
                variant="outline"
                disabled={lendoDia}
                onClick={() => lerDeNovo()}
              >
                {lendoDia ? <Loader2 className="animate-spin" /> : <RefreshCw />}
                Tentar de novo
              </Button>
            }
          >
            Sem saber o que já foi lançado, não dá para somar. Seu contador
            continua salvo.
          </Alerta>
        ) : null}
      </div>

      <div className="grid min-h-[min(20rem,45dvh)] flex-1 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <nav
          aria-label="O que lançar"
          className="flex flex-row gap-1 overflow-x-auto border-b border-border p-2 sm:flex-col sm:overflow-y-auto sm:border-r sm:border-b-0"
        >
          {ABAS.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAba(a.id)}
              className={cn(
                "shrink-0 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                // `background` e não `secondary`: no tema escuro
                // `--secondary` é #1c2027, a MESMA cor de `--popover`, que é
                // a superfície do modal — o item escolhido ficava sem fundo
                // nenhum e só o peso da letra o distinguia. `--background`
                // é mais fundo que a superfície nos dois temas, então a aba
                // escolhida afunda em vez de sumir.
                aba === a.id
                  ? "bg-background text-foreground"
                  : "text-muted-foreground hover:bg-background/50 hover:text-foreground",
              )}
            >
              {a.rotulo}
              <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
                {a.id === "servicos"
                  ? totalServicos.quantidade
                  : totalProdutos.quantidade}
              </span>
            </button>
          ))}
        </nav>

        <div className="flex min-h-0 flex-col overflow-y-auto">
          {aba === "servicos" ? (
            <Tabela
              itens={servicos}
              contador={contador.servicos}
              jaLancado={dia0.servicos}
              travado={travado || semBarbeiro}
              aviso={
                semBarbeiro
                  ? "Escolha um barbeiro acima para lançar serviços."
                  : null
              }
              vazio="Nenhum serviço ativo. Cadastre em Configurar agenda."
              aoMudar={(id, n) => mudar("servicos", id, n)}
            />
          ) : (
            <Tabela
              itens={produtos}
              contador={contador.produtos}
              jaLancado={dia0.produtos}
              travado={travado}
              aviso={null}
              vazio="Nenhum produto cadastrado. Cadastre em Estoque."
              aoMudar={(id, n) => mudar("loja", id, n)}
            />
          )}
        </div>
      </div>
    </Modal>
  );
}

function resumoDoLancamento(servicos: number, produtos: number): string {
  const partes: string[] = [];
  if (servicos > 0) {
    partes.push(servicos === 1 ? "1 serviço" : `${servicos} serviços`);
  }
  if (produtos > 0) {
    partes.push(produtos === 1 ? "1 produto" : `${produtos} produtos`);
  }
  return partes.length > 0 ? `${partes.join(" e ")}.` : "O dia foi corrigido.";
}

function Tabela({
  itens,
  contador,
  jaLancado,
  travado,
  aviso,
  vazio,
  aoMudar,
}: {
  itens: ItemDoRegistro[];
  contador: Record<string, number>;
  jaLancado: Record<string, number>;
  /** Lendo o dia, gravando, ou serviço sem barbeiro escolhido. */
  travado: boolean;
  aviso: string | null;
  vazio: string;
  aoMudar: (id: string, quantidade: number) => void;
}) {
  if (itens.length === 0) {
    return <p className="p-4 text-sm text-muted-foreground">{vazio}</p>;
  }

  return (
    <div className="flex flex-col">
      {aviso ? (
        <p className="border-b border-border bg-secondary/40 px-4 py-2.5 text-sm text-muted-foreground">
          {aviso}
        </p>
      ) : null}

      <table className="w-full text-sm">
        <caption className="sr-only">
          Contador de cada item, ainda não lançado
        </caption>
        <thead className="sticky top-0 z-10 bg-popover">
          <tr className="border-b border-border text-left">
            <th scope="col" className="px-4 py-2 font-medium">
              Item
            </th>
            <th
              scope="col"
              className="hidden px-2 py-2 text-right font-medium sm:table-cell"
            >
              Preço
            </th>
            <th
              scope="col"
              className="w-px py-2 pr-4 text-center font-medium sm:pl-4"
            >
              Quantos
            </th>
          </tr>
        </thead>
        <tbody>
          {itens.map((item) => {
            const quantidade = noContador(item.id, contador, jaLancado);
            const lancado = jaLancado[item.id] ?? 0;
            const { minimo, maximo } = limitesDoContador(lancado);
            const faltou = item.unidades !== null && quantidade > item.unidades;

            return (
              <tr key={item.id} className="border-b border-border/60">
                <td className="py-2 pr-2 pl-4 wrap-anywhere sm:pr-4">
                  <label
                    htmlFor={`manual-${item.id}`}
                    className="block cursor-pointer"
                  >
                    <span className="font-medium">{item.nome}</span>
                    {item.detalhe ? (
                      <span className="block text-xs text-muted-foreground">
                        {item.detalhe}
                      </span>
                    ) : null}
                    {/* No celular o preço desce para cá: com a coluna dele,
                        os botões de − e + espremeriam o nome. */}
                    <span className="block text-xs text-muted-foreground tabular-nums sm:hidden">
                      {moeda(item.precoCentavos)}
                    </span>
                    {lancado > 0 ? (
                      <span className="block text-xs font-medium tabular-nums">
                        {lancado === 1 ? "1 já lançado" : `${lancado} já lançados`}
                        {quantidade !== 0 ? `, vai a ${lancado + quantidade}` : ""}
                      </span>
                    ) : null}
                  </label>
                </td>
                <td className="hidden px-2 py-2 text-right whitespace-nowrap tabular-nums text-muted-foreground sm:table-cell">
                  {moeda(item.precoCentavos)}
                </td>
                <td className="py-2 pr-4 sm:pl-4">
                  {/* Âmbar a pedido do Gabriel (19/12/2026): exceção à regra
                      de um botão âmbar por tela. `tabIndex={-1}`: no teclado o
                      Tab segue de campo em campo, como antes. */}
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      type="button"
                      size="icon-lg"
                      className="max-sm:w-11"
                      aria-label={`Diminuir ${item.nome}`}
                      tabIndex={-1}
                      disabled={travado || quantidade <= minimo}
                      onClick={() => aoMudar(item.id, quantidade - 1)}
                    >
                      <Minus />
                    </Button>
                    <Input
                      id={`manual-${item.id}`}
                      // `inputMode` e não `type=number`: a rodinha do mouse
                      // muda o valor de um `number` sem querer, e o teclado
                      // do celular já vem numérico com isto.
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={4}
                      value={quantidade === 0 ? "" : String(quantidade)}
                      placeholder="0"
                      disabled={travado}
                      aria-invalid={faltou || undefined}
                      aria-label={`Quantos ${item.nome}`}
                      onChange={(e) =>
                        aoMudar(item.id, quantidadeDigitada(e.target.value))
                      }
                      className={cn(
                        "w-12 shrink-0 px-1 text-center tabular-nums sm:w-14",
                        faltou && "border-destructive",
                      )}
                    />
                    <Button
                      type="button"
                      size="icon-lg"
                      className="max-sm:w-11"
                      aria-label={`Aumentar ${item.nome}`}
                      tabIndex={-1}
                      disabled={travado || quantidade >= maximo}
                      onClick={() => aoMudar(item.id, quantidade + 1)}
                    >
                      <Plus />
                    </Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <p className="px-4 py-3 text-xs text-muted-foreground">
        O contador fica salvo neste aparelho até você lançar. Errou um
        lançamento? Use o − abaixo de zero para tirar do dia.
      </p>
    </div>
  );
}
