"use client";

import * as React from "react";
import { CalendarDays, X } from "lucide-react";

import { Calendario } from "@/components/ui/calendario";
import { propsDoCampo, useCampo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverAncora,
  PopoverConteudo,
  PopoverGatilho,
} from "@/components/ui/popover";
import {
  dataDeTexto,
  intervaloDaSemana,
  mascaraDeData,
  somarDias,
} from "@/lib/calendario";
import { dataCurta, mesPorExtenso } from "@/lib/formato";
import { cn } from "@/lib/utils";

/**
 * Os campos de data do BARBOS: `InputData`, `InputSemana` e `InputMes`.
 *
 * Substituem o `input` nativo de data, semana e mês, cujo calendário muda de
 * cara em cada navegador (e o de semana e mês nem existe no Safari e no
 * Firefox do computador). Os valores continuam nos formatos do nativo:
 * AAAA-MM-DD, AAAA-Www e AAAA-MM, com "" para vazio.
 */

function focarNoCalendario(painel: HTMLElement | null) {
  painel?.querySelector<HTMLElement>("[data-foco]")?.focus();
}

/**
 * Um dia. Dá para digitar (dd/mm/aaaa) ou escolher na folhinha.
 *
 * `aoMudar` só recebe data inteira e permitida; o que ficou pela metade volta
 * ao valor anterior ao sair do campo. Com `required` não há "limpar".
 */
export function InputData({
  valor,
  aoMudar,
  minimo,
  maximo,
  required,
  disabled,
  className,
  ...props
}: {
  valor: string;
  aoMudar: (valor: string) => void;
  minimo?: string;
  maximo?: string;
} & Pick<
  React.ComponentProps<"input">,
  "id" | "required" | "disabled" | "className" | "aria-label"
>) {
  const [aberto, setAberto] = React.useState(false);
  /** O que está sendo digitado; `null` quando o campo só mostra o valor. */
  const [rascunho, setRascunho] = React.useState<string | null>(null);
  const campo = React.useRef<HTMLInputElement>(null);
  const caixa = React.useRef<HTMLDivElement>(null);
  const painel = React.useRef<HTMLDivElement>(null);
  const abriuPeloTeclado = React.useRef(false);

  const permitido = (iso: string) =>
    !(minimo && iso < minimo) && !(maximo && iso > maximo);

  const digitada = rascunho ? dataDeTexto(rascunho) : null;
  const recusada =
    rascunho?.length === 10 && (!digitada || !permitido(digitada));

  function digitar(texto: string) {
    const novo = mascaraDeData(texto);
    const iso = dataDeTexto(novo);
    if (iso && permitido(iso)) {
      setRascunho(null);
      aoMudar(iso);
      return;
    }
    setRascunho(novo);
    if (novo === "" && !required) aoMudar("");
  }

  const mostraLimpar = Boolean(valor) && !required && !disabled;

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverAncora asChild>
        <div ref={caixa} className="relative w-full min-w-0">
          <Input
            {...props}
            ref={campo}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Selecione a data"
            role="combobox"
            aria-haspopup="dialog"
            aria-expanded={aberto}
            {...(recusada ? { "aria-invalid": true } : null)}
            required={required}
            disabled={disabled}
            value={rascunho ?? (valor ? dataCurta(valor) : "")}
            onChange={(e) => digitar(e.target.value)}
            onBlur={() => setRascunho(null)}
            // No toque, o teclado do celular subiria por cima da folhinha.
            onPointerDown={(e) => {
              e.currentTarget.inputMode =
                e.pointerType === "touch" ? "none" : "numeric";
            }}
            onClick={(e) => {
              if (aberto) return;
              setAberto(true);
              // Já selecionado: quem está no computador digita por cima.
              if (e.currentTarget.inputMode !== "none") {
                e.currentTarget.select();
              }
            }}
            onKeyDown={(e) => {
              if (e.key !== "ArrowDown") return;
              e.preventDefault();
              if (aberto) {
                focarNoCalendario(painel.current);
              } else {
                abriuPeloTeclado.current = true;
                setAberto(true);
              }
            }}
            className={cn(
              "cursor-pointer pr-11 tabular-nums",
              aberto && "border-ring",
              className,
            )}
          />

          {mostraLimpar ? (
            <button
              type="button"
              aria-label="Limpar data"
              onClick={() => {
                setRascunho(null);
                setAberto(false);
                aoMudar("");
              }}
              className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          ) : (
            <CalendarDays
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
          )}
        </div>
      </PopoverAncora>

      <PopoverConteudo
        ref={painel}
        aria-label="Escolher data"
        onOpenAutoFocus={(e) => {
          // O cursor fica no campo, para dar para digitar com a folha aberta.
          e.preventDefault();
          if (abriuPeloTeclado.current) focarNoCalendario(painel.current);
          abriuPeloTeclado.current = false;
        }}
        onCloseAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={() => campo.current?.focus()}
        // Tocar no próprio campo não é "tocar fora".
        onInteractOutside={(e) => {
          if (caixa.current?.contains(e.target as Node)) e.preventDefault();
        }}
      >
        <Calendario
          // Data digitada com a folha aberta: a folha vai até ela.
          key={valor}
          valor={valor}
          minimo={minimo}
          maximo={maximo}
          aoEscolher={(iso) => {
            setRascunho(null);
            setAberto(false);
            campo.current?.focus();
            aoMudar(iso);
          }}
        />
      </PopoverConteudo>
    </Popover>
  );
}

type PropsDoBotao = {
  valor: string;
  aoMudar: (valor: string) => void;
  id?: string;
};

/** Uma semana, de segunda a domingo. Tocar em qualquer dia escolhe a semana. */
export function InputSemana(props: PropsDoBotao) {
  const semana = intervaloDaSemana(props.valor);
  const texto = semana
    ? `${dataCurta(semana.inicio).slice(0, 5)} a ${dataCurta(somarDias(semana.fim, -1))}`
    : null;
  return (
    <BotaoComCalendario
      {...props}
      modo="semana"
      texto={texto}
      vazio="Escolha a semana"
    />
  );
}

/** Um mês inteiro. */
export function InputMes(props: PropsDoBotao) {
  return (
    <BotaoComCalendario
      {...props}
      modo="mes"
      texto={props.valor ? mesPorExtenso(props.valor) : null}
      vazio="Escolha o mês"
    />
  );
}

/** Semana e mês não têm escrita óbvia, então aqui não se digita: só escolhe. */
function BotaoComCalendario({
  valor,
  aoMudar,
  modo,
  texto,
  vazio,
  id,
}: PropsDoBotao & {
  modo: "semana" | "mes";
  texto: string | null;
  vazio: string;
}) {
  const [aberto, setAberto] = React.useState(false);
  const painel = React.useRef<HTMLDivElement>(null);
  const campo = useCampo();

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverGatilho
        // `combobox`, como no Select: o leitor lê o rótulo E o valor.
        role="combobox"
        {...propsDoCampo(campo, { id })}
        className={cn(
          "flex h-12 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 py-2 text-base tabular-nums transition-colors outline-none",
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-open:border-ring",
          "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        )}
      >
        <span className={cn("truncate", !texto && "text-muted-foreground")}>
          {texto ?? vazio}
        </span>
        <CalendarDays
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      </PopoverGatilho>

      <PopoverConteudo
        ref={painel}
        aria-label={vazio}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          focarNoCalendario(painel.current);
        }}
      >
        <Calendario
          modo={modo}
          valor={valor}
          aoEscolher={(novo) => {
            setAberto(false);
            aoMudar(novo);
          }}
        />
      </PopoverConteudo>
    </Popover>
  );
}
