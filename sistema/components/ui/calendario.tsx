"use client";

import * as React from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DIAS_SEMANA } from "@/lib/agenda/tipos";
import {
  diasDaFolha,
  intervaloDaSemana,
  semanaDoDia,
  somarDias,
  somarMeses,
} from "@/lib/calendario";
import { hojeNaBarbearia, mesPorExtenso } from "@/lib/formato";
import { cn } from "@/lib/utils";

const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const ANOS_POR_FOLHA = 12;

type Tela = "dias" | "meses" | "anos";

/**
 * A folhinha que abre nos campos de data (ver `input-data.tsx`) e a que fica
 * aberta nas folgas de Configurar agenda.
 *
 * O mês e o ano do título são botões: tocar troca a folha pela grade de meses
 * ou de anos, no mesmo lugar. Menu por cima de menu, dentro de um modal, é
 * onde o dedo se perde.
 *
 * Dois tamanhos: compacto (32px) no mouse e 44px quando quem aponta é o dedo
 * (`pointer-coarse`). No computador a folha grande tapava meio formulário.
 *
 * `valor` e o que `aoEscolher` devolve seguem o `modo`, nos mesmos formatos do
 * input nativo: AAAA-MM-DD (dia), AAAA-Www (semana) e AAAA-MM (mes).
 *
 * Em `varios`, quem manda são os `marcados`, e `aoEscolher` recebe o dia tocado
 * para marcar ou desmarcar. Ali os dias do mês vizinho não aparecem: o toque
 * grava na hora, e um "31" que é do mês passado seria armadilha.
 */
export function Calendario({
  modo = "dia",
  valor = "",
  marcados,
  aoEscolher,
  minimo,
  maximo,
  ocupado = false,
  className,
}: {
  modo?: "dia" | "semana" | "mes" | "varios";
  valor?: string;
  /** Datas AAAA-MM-DD já marcadas — só no modo `varios`. */
  marcados?: Set<string>;
  aoEscolher: (valor: string) => void;
  /** AAAA-MM-DD, inclusive. */
  minimo?: string;
  /** AAAA-MM-DD, inclusive. */
  maximo?: string;
  /** Gravando: ignora o toque, sem apagar a folha nem perder o foco. */
  ocupado?: boolean;
  className?: string;
}) {
  const hoje = hojeNaBarbearia();
  const semana = modo === "semana" ? intervaloDaSemana(valor) : null;
  const inicio =
    modo === "semana"
      ? (semana?.inicio ?? "")
      : modo === "mes" && valor
        ? `${valor}-01`
        : valor;
  const fim = semana ? somarDias(semana.fim, -1) : inicio;

  function dentro(iso: string): string {
    if (minimo && iso < minimo) return minimo;
    if (maximo && iso > maximo) return maximo;
    return iso;
  }

  const telaInicial: Tela = modo === "mes" ? "meses" : "dias";
  const [tela, setTela] = React.useState<Tela>(telaInicial);
  // O dia sob o cursor. O mês e o ano visíveis saem dele: um estado só.
  const [foco, setFoco] = React.useState(() => dentro(inicio || hoje));

  const raiz = React.useRef<HTMLDivElement>(null);
  const moverFoco = React.useRef(false);

  React.useEffect(() => {
    if (!moverFoco.current) return;
    moverFoco.current = false;
    raiz.current?.querySelector<HTMLElement>("[data-foco]")?.focus();
  }, [foco, tela]);

  const mes = foco.slice(0, 7);
  const ano = Number(foco.slice(0, 4));
  const primeiroAno = Math.floor(ano / ANOS_POR_FOLHA) * ANOS_POR_FOLHA;

  /** O período inteiro cai fora do permitido? Aceita AAAA, AAAA-MM ou dia. */
  function bloqueado(periodo: string): boolean {
    const n = periodo.length;
    return Boolean(
      (minimo && periodo < minimo.slice(0, n)) ||
        (maximo && periodo > maximo.slice(0, n)),
    );
  }

  const passoEmMeses =
    tela === "dias" ? 1 : tela === "meses" ? 12 : 12 * ANOS_POR_FOLHA;
  const nomeDoPasso =
    tela === "dias"
      ? ["Mês anterior", "Próximo mês"]
      : tela === "meses"
        ? ["Ano anterior", "Próximo ano"]
        : ["Anos anteriores", "Próximos anos"];

  function semSaida(direcao: -1 | 1): boolean {
    if (tela === "dias") return bloqueado(somarMeses(foco, direcao).slice(0, 7));
    if (tela === "meses") return bloqueado(String(ano + direcao));
    return bloqueado(
      String(direcao < 0 ? primeiroAno - 1 : primeiroAno + ANOS_POR_FOLHA),
    );
  }

  function irPara(iso: string, proxima: Tela) {
    moverFoco.current = true;
    setFoco(dentro(iso));
    setTela(proxima);
  }

  function aoTeclar(e: React.KeyboardEvent) {
    const coluna = colunas.findIndex(
      (d) => d.numero === new Date(`${foco}T12:00:00`).getDay(),
    );
    const destino: Record<string, () => string> = {
      ArrowLeft: () => somarDias(foco, -1),
      ArrowRight: () => somarDias(foco, 1),
      ArrowUp: () => somarDias(foco, -7),
      ArrowDown: () => somarDias(foco, 7),
      Home: () => somarDias(foco, -coluna),
      End: () => somarDias(foco, 6 - coluna),
      PageUp: () => somarMeses(foco, -1),
      PageDown: () => somarMeses(foco, 1),
    };
    if (!destino[e.key]) return;
    e.preventDefault();
    irPara(destino[e.key](), "dias");
  }

  // A semana do filtro vai de segunda a domingo; a folha dela também, senão a
  // faixa marcada quebraria em duas linhas.
  const primeiroDia = modo === "semana" ? 1 : 0;
  const colunas = [
    ...DIAS_SEMANA.slice(primeiroDia),
    ...DIAS_SEMANA.slice(0, primeiroDia),
  ];

  return (
    <div
      ref={raiz}
      data-slot="calendario"
      aria-busy={ocupado || undefined}
      className={cn(
        "flex w-62 flex-col gap-2 p-3 pointer-coarse:w-[min(21.5rem,calc(100vw-1.5rem))] pointer-coarse:p-2",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 pointer-coarse:size-11"
          disabled={semSaida(-1)}
          onClick={() => setFoco(dentro(somarMeses(foco, -passoEmMeses)))}
          aria-label={nomeDoPasso[0]}
        >
          <ChevronLeft />
        </Button>

        <div className="flex items-center">
          {tela === "anos" ? (
            <span className="px-2 text-sm font-semibold tabular-nums pointer-coarse:text-base">
              {primeiroAno} – {primeiroAno + ANOS_POR_FOLHA - 1}
            </span>
          ) : (
            <>
              {modo !== "mes" ? (
                <BotaoDoTitulo
                  aberto={tela === "meses"}
                  rotulo={`Trocar o mês: ${MESES[Number(mes.slice(5)) - 1]}`}
                  onClick={() => setTela(tela === "meses" ? "dias" : "meses")}
                >
                  {MESES[Number(mes.slice(5)) - 1].slice(0, 3)}
                </BotaoDoTitulo>
              ) : null}
              <BotaoDoTitulo
                aberto={false}
                rotulo={`Trocar o ano: ${ano}`}
                onClick={() => irPara(foco, "anos")}
              >
                {ano}
              </BotaoDoTitulo>
            </>
          )}
          <span className="sr-only" aria-live="polite">
            {tela === "dias" ? mesPorExtenso(mes) : null}
          </span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 pointer-coarse:size-11"
          disabled={semSaida(1)}
          onClick={() => setFoco(dentro(somarMeses(foco, passoEmMeses)))}
          aria-label={nomeDoPasso[1]}
        >
          <ChevronRight />
        </Button>
      </div>

      {tela === "dias" ? (
        <div
          className={cn(
            "grid grid-cols-7 gap-y-1",
            // Dois dias seguidos são duas marcas, não uma faixa.
            modo === "varios" && "gap-x-1",
          )}
          onKeyDown={aoTeclar}
        >
          {colunas.map((d) => (
            <abbr
              key={d.numero}
              title={d.nome}
              className="pb-1 text-center text-xs text-muted-foreground lowercase no-underline"
            >
              {d.curto}
            </abbr>
          ))}

          {diasDaFolha(mes, primeiroDia).map((data) => {
            const varios = modo === "varios";
            if (varios && !data.startsWith(mes)) {
              return <span key={data} aria-hidden="true" />;
            }
            const marcado = varios
              ? Boolean(marcados?.has(data))
              : Boolean(inicio) && data >= inicio && data <= fim;
            const ponta = varios ? marcado : data === inicio || data === fim;
            return (
              <button
                key={data}
                type="button"
                data-dia={data}
                data-foco={data === foco ? "" : undefined}
                tabIndex={data === foco ? 0 : -1}
                disabled={bloqueado(data)}
                aria-pressed={marcado}
                aria-current={data === hoje ? "date" : undefined}
                aria-label={rotuloDoDia(data)}
                onClick={() => {
                  if (ocupado) return;
                  if (varios) setFoco(data);
                  aoEscolher(modo === "semana" ? semanaDoDia(data) : data);
                }}
                className={cn(
                  CELULA,
                  !marcado && "rounded-md hover:bg-foreground/10",
                  !data.startsWith(mes) && !marcado && "text-muted-foreground",
                  data === hoje &&
                    !ponta &&
                    "ring-1 ring-accent-foreground ring-inset",
                  marcado && !ponta && "bg-accent",
                  ponta && MARCADO,
                  ponta &&
                    (inicio === fim
                      ? "rounded-md"
                      : data === inicio
                        ? "rounded-l-md"
                        : "rounded-r-md"),
                )}
              >
                {Number(data.slice(8))}
              </button>
            );
          })}
        </div>
      ) : null}

      {tela === "meses" ? (
        <div className="grid grid-cols-4 gap-1">
          {MESES.map((nome, i) => {
            const este = `${ano}-${String(i + 1).padStart(2, "0")}`;
            return (
              <CelulaDaGrade
                key={nome}
                rotulo={nome}
                marcado={modo === "mes" ? este === valor : este === mes}
                atual={este === hoje.slice(0, 7)}
                foco={este === mes}
                disabled={bloqueado(este)}
                onClick={() =>
                  modo === "mes"
                    ? aoEscolher(este)
                    : irPara(
                        somarMeses(foco, i + 1 - Number(mes.slice(5))),
                        "dias",
                      )
                }
              >
                {nome.slice(0, 3)}
              </CelulaDaGrade>
            );
          })}
        </div>
      ) : null}

      {tela === "anos" ? (
        <div className="grid grid-cols-4 gap-1">
          {Array.from({ length: ANOS_POR_FOLHA }, (_, i) => {
            const este = primeiroAno + i;
            return (
              <CelulaDaGrade
                key={este}
                rotulo={String(este)}
                marcado={este === ano}
                atual={este === Number(hoje.slice(0, 4))}
                foco={este === ano}
                disabled={bloqueado(String(este))}
                onClick={() =>
                  irPara(somarMeses(foco, (este - ano) * 12), telaInicial)
                }
              >
                {este}
              </CelulaDaGrade>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

const CELULA = cn(
  "flex min-h-8 items-center justify-center text-sm tabular-nums transition-colors pointer-coarse:min-h-11 pointer-coarse:text-base",
  "focus-visible:relative focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
  "disabled:pointer-events-none disabled:opacity-35",
);

const MARCADO = "bg-primary font-semibold text-primary-foreground";

function CelulaDaGrade({
  rotulo,
  marcado,
  atual,
  foco,
  ...props
}: {
  rotulo: string;
  marcado: boolean;
  atual: boolean;
  foco: boolean;
} & Omit<React.ComponentProps<"button">, "className">) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      aria-pressed={marcado}
      data-foco={foco ? "" : undefined}
      className={cn(
        CELULA,
        "rounded-md",
        marcado ? MARCADO : "hover:bg-foreground/10",
        atual && !marcado && "ring-1 ring-accent-foreground ring-inset",
      )}
      {...props}
    />
  );
}

function BotaoDoTitulo({
  aberto,
  rotulo,
  onClick,
  children,
}: {
  aberto: boolean;
  rotulo: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={rotulo}
      aria-expanded={aberto}
      onClick={onClick}
      className="flex min-h-8 items-center gap-1 rounded-md px-2 text-sm font-semibold pointer-coarse:min-h-11 pointer-coarse:text-base tabular-nums transition-colors hover:bg-foreground/10 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {children}
      <ChevronDown
        aria-hidden="true"
        className={cn(
          "size-3.5 text-muted-foreground transition-transform",
          aberto && "rotate-180",
        )}
      />
    </button>
  );
}

function rotuloDoDia(data: string): string {
  return new Date(`${data}T12:00:00`).toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}
