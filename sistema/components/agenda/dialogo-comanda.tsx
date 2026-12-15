"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Loader2, Pencil } from "lucide-react";

import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { buscarComanda } from "@/lib/agenda/api";
import { chaves } from "@/lib/query";
import {
  totalDaComanda,
  type Agendamento,
  type ItemDaComanda,
} from "@/lib/agenda/tipos";
import {
  centavosDeTexto,
  mascararPreco,
  moeda,
  textoDeCentavos,
} from "@/lib/formato";
import { cn } from "@/lib/utils";

/**
 * A comanda do atendimento: o serviço, o que o cliente consumiu e o total.
 *
 * Abre no lugar de concluir direto. Concluir era um toque só; agora é um
 * toque, uma conferida e um toque — e essa conferida é o ponto: é o momento
 * em que o barbeiro diz o valor em voz alta para o cliente. Fechar sem ver o
 * consumo é como o refrigerante deixa de ser cobrado.
 *
 * O consumo vem da loja, das compras lançadas neste agendamento. Serviço e
 * produtos carregam preço congelado, então a comanda de ontem continua
 * batendo depois de qualquer reajuste.
 *
 * O valor do serviço é editável aqui: o barbeiro dá desconto no balcão, e o
 * que entra no caixa é o que foi cobrado, não o da tabela. O novo valor só é
 * gravado no Concluir — fechar a comanda sem concluir não muda nada.
 */
export function DialogoComanda({
  aberto,
  aoMudarAberto,
  agendamento,
  aoConcluir,
  concluindo,
}: {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  agendamento: Agendamento | null;
  /** `precoCentavos` presente = o valor do serviço mudou na comanda. */
  aoConcluir: (precoCentavos?: number) => void;
  concluindo: boolean;
}) {
  if (!agendamento) return null;

  return (
    <Conteudo
      key={agendamento.id}
      aberto={aberto}
      aoMudarAberto={aoMudarAberto}
      agendamento={agendamento}
      aoConcluir={aoConcluir}
      concluindo={concluindo}
    />
  );
}

function Conteudo({
  aberto,
  aoMudarAberto,
  agendamento: a,
  aoConcluir,
  concluindo,
}: {
  aberto: boolean;
  aoMudarAberto: (aberto: boolean) => void;
  agendamento: Agendamento;
  /** `precoCentavos` presente = o valor do serviço mudou na comanda. */
  aoConcluir: (precoCentavos?: number) => void;
  concluindo: boolean;
}) {
  const {
    data: itens,
    isPending,
    isError,
  } = useQuery({
    queryKey: chaves.agenda.comanda(a.id),
    queryFn: () => buscarComanda(a.id),
    enabled: aberto,
    // Sem cache aqui: o cliente pode ter pedido a bebida trinta segundos
    // atrás, e comanda desatualizada é dinheiro que não entra no caixa.
    staleTime: 0,
    refetchOnMount: "always",
  });

  // O valor cobrado pelo serviço. Nasce no da agenda; o barbeiro mexe quando
  // deu desconto. Enquanto o campo está aberto, vale o que está digitado —
  // senão o total do botão mostraria um número e gravaria outro.
  const [valorCobrado, setValorCobrado] = useState(a.precoCentavos);
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState("");

  const digitado = editando ? centavosDeTexto(texto) : valorCobrado;
  const valorInvalido = digitado === null;
  const servicoCentavos = digitado ?? valorCobrado;

  const lista = itens ?? [];
  const { produtosCentavos, totalCentavos } = totalDaComanda(
    servicoCentavos,
    lista,
  );

  function abrirEdicao() {
    setTexto(textoDeCentavos(valorCobrado));
    setEditando(true);
  }

  function confirmarEdicao() {
    if (digitado === null) return;
    setValorCobrado(digitado);
    setEditando(false);
  }

  function cancelarEdicao() {
    setEditando(false);
  }

  function concluir() {
    if (digitado === null) return;
    aoConcluir(digitado === a.precoCentavos ? undefined : digitado);
  }

  // Enquanto o consumo não chegou, o total mostrado seria só o do serviço — e
  // um número que pula de R$ 30 para R$ 35 depois de lido em voz alta é pior
  // que um número que ainda não apareceu.
  const somandoAinda = isPending;

  return (
    <Modal
      aberto={aberto}
      aoMudarAberto={aoMudarAberto}
      tamanho="medio"
      titulo="Comanda"
      descricao={`${a.clienteNome} · ${a.horario}`}
      rodape={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={() => aoMudarAberto(false)}
            disabled={concluindo}
          >
            Voltar
          </Button>
          <Button
            type="button"
            size="lg"
            onClick={concluir}
            disabled={concluindo || somandoAinda || valorInvalido}
          >
            {concluindo ? <Loader2 className="animate-spin" /> : <Check />}
            {somandoAinda ? "Somando…" : `Concluir · ${moeda(totalCentavos)}`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Secao titulo="Serviço">
          <LinhaDoServico
            nome={a.servico.nome}
            precoAgendado={a.precoCentavos}
            valorCobrado={valorCobrado}
            editando={editando}
            texto={texto}
            invalido={valorInvalido}
            desabilitado={concluindo}
            aoEditar={abrirEdicao}
            aoDigitar={(t) => setTexto(mascararPreco(t))}
            aoConfirmar={confirmarEdicao}
            aoCancelar={cancelarEdicao}
          />
        </Secao>

        <Secao titulo="Consumo">
          {isPending ? (
            <div
              role="status"
              aria-label="Carregando o consumo"
              className="h-11 animate-pulse rounded-lg bg-secondary"
            />
          ) : isError ? (
            <Alerta tom="aviso" titulo="Não carreguei o consumo">
              O atendimento pode ser concluído assim mesmo — mas confira no
              balcão se o cliente levou algum produto.
            </Alerta>
          ) : lista.length === 0 ? (
            <p className="py-2 text-sm text-muted-foreground">
              Nenhum produto lançado neste atendimento.
            </p>
          ) : (
            <ul className="flex flex-col">
              {lista.map((item) => (
                <li key={item.id}>
                  <LinhaDeItem item={item} />
                </li>
              ))}
            </ul>
          )}
        </Secao>

        {/* O total é o que o barbeiro fala em voz alta — então é a única
            coisa grande da tela. */}
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-4">
          <div className="flex flex-col">
            <span className="font-semibold">Total</span>
            {produtosCentavos > 0 ? (
              <span className="text-sm text-muted-foreground">
                Serviço <span data-numero>{moeda(servicoCentavos)}</span> +
                produtos <span data-numero>{moeda(produtosCentavos)}</span>
              </span>
            ) : null}
          </div>

          {somandoAinda ? (
            <span
              aria-hidden="true"
              className="h-7 w-24 animate-pulse rounded-md bg-secondary"
            />
          ) : (
            <span data-numero className="text-2xl font-bold">
              {moeda(totalCentavos)}
            </span>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Secao({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {titulo}
      </h3>
      {children}
    </section>
  );
}

function Linha({
  nome,
  detalhe,
  valor,
  className,
}: {
  nome: string;
  detalhe?: string;
  valor: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-h-11 items-center justify-between gap-3 py-1",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col">
        <span className="truncate">{nome}</span>
        {detalhe ? (
          <span className="text-sm text-muted-foreground">{detalhe}</span>
        ) : null}
      </div>
      <span data-numero className="shrink-0 font-semibold">
        {moeda(valor)}
      </span>
    </div>
  );
}

function LinhaDeItem({ item }: { item: ItemDaComanda }) {
  return (
    <Linha
      nome={`${item.quantidade}× ${item.nome}`}
      // O unitário só aparece quando há mais de um: com quantidade 1 ele
      // repetiria o número da direita.
      detalhe={
        item.quantidade > 1 ? `${moeda(item.precoCentavos)} cada` : undefined
      }
      valor={item.precoCentavos * item.quantidade}
    />
  );
}

/**
 * A linha do serviço, com o valor editável.
 *
 * Fechada, o valor é um botão (toque no número = editar, que é onde o dedo
 * vai). Aberta, vira campo com o teclado numérico; Enter ou "OK" confirmam,
 * Esc volta sem mudar. Quando o valor difere do agendado, a linha diz o de
 * antes e a diferença POR ESCRITO — desconto nunca só pela cor.
 */
function LinhaDoServico({
  nome,
  precoAgendado,
  valorCobrado,
  editando,
  texto,
  invalido,
  desabilitado,
  aoEditar,
  aoDigitar,
  aoConfirmar,
  aoCancelar,
}: {
  nome: string;
  precoAgendado: number;
  valorCobrado: number;
  editando: boolean;
  texto: string;
  invalido: boolean;
  desabilitado: boolean;
  aoEditar: () => void;
  aoDigitar: (texto: string) => void;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}) {
  const botaoRef = useRef<HTMLButtonElement>(null);
  const campoRef = useRef<HTMLInputElement>(null);

  // Esc no campo fecha só o campo. O Radix ouve o Esc no `document`, em fase
  // de CAPTURA — antes de qualquer handler do React —, então o
  // `stopPropagation` do `onKeyDown` chegaria tarde e o modal fecharia junto.
  // A janela captura antes do documento: é o único lugar que chega primeiro.
  useEffect(() => {
    if (!editando) return;

    function aoTeclar(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.target !== campoRef.current) return;
      e.stopPropagation();
      e.preventDefault();
      aoCancelar();
      requestAnimationFrame(() => botaoRef.current?.focus());
    }

    window.addEventListener("keydown", aoTeclar, true);
    return () => window.removeEventListener("keydown", aoTeclar, true);
  }, [editando, aoCancelar]);

  const diferenca = valorCobrado - precoAgendado;

  const detalhe =
    diferenca === 0
      ? undefined
      : `Era ${moeda(precoAgendado)} · ${
          diferenca < 0
            ? `desconto de ${moeda(-diferenca)}`
            : `acréscimo de ${moeda(diferenca)}`
        }`;

  if (editando) {
    return (
      <div className="flex flex-col gap-2 py-1">
        <span className="truncate">{nome}</span>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            aoConfirmar();
            // Devolve o foco ao valor, para o teclado não cair no topo do modal.
            requestAnimationFrame(() => botaoRef.current?.focus());
          }}
        >
          <div className="relative min-w-0 flex-1">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            >
              R$
            </span>
            <Input
              autoFocus
              inputMode="numeric"
              enterKeyHint="done"
              aria-label={`Valor cobrado pelo serviço ${nome}`}
              aria-invalid={invalido || undefined}
              placeholder="0,00"
              value={texto}
              onChange={(e) => aoDigitar(e.target.value)}
              ref={campoRef}
              onFocus={(e) => e.currentTarget.select()}
              data-numero
              className="pl-10 font-semibold"
            />
          </div>
          <Button type="submit" variant="outline" disabled={invalido}>
            <Check />
            OK
          </Button>
        </form>
        <p className="text-sm text-muted-foreground">
          Agendado por {moeda(precoAgendado)}. Digite o valor que o cliente
          pagou.
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-11 items-center justify-between gap-3 py-1">
      <div className="flex min-w-0 flex-col">
        <span className="truncate">{nome}</span>
        {detalhe ? (
          <span className="text-sm text-muted-foreground">{detalhe}</span>
        ) : null}
      </div>
      <Button
        ref={botaoRef}
        type="button"
        variant="ghost"
        onClick={aoEditar}
        disabled={desabilitado}
        aria-label={`Editar valor do serviço, ${moeda(valorCobrado)}`}
        className="-mr-2 shrink-0 font-semibold"
      >
        <span data-numero>{moeda(valorCobrado)}</span>
        <Pencil aria-hidden="true" className="text-muted-foreground" />
      </Button>
    </div>
  );
}
