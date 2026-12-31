"use client";

import { InputDeTempo } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DIAS_SEMANA, type TurnoHorario } from "@/lib/agenda/tipos";
import { cn } from "@/lib/utils";

/**
 * Dias e horas de atendimento. Os mesmos em Configurar agenda (a barbearia)
 * e nos horários de cada barbeiro (0052).
 */

/** Só os botões, para quem põe mais coisa na mesma fileira. */
export function BotoesDosDias({
  dias,
  aoMudar,
}: {
  dias: number[];
  aoMudar: (dias: number[]) => void;
}) {
  return DIAS_SEMANA.map((d) => {
    const atende = dias.includes(d.numero);
    return (
      <button
        key={d.numero}
        type="button"
        onClick={() =>
          aoMudar(
            atende
              ? dias.filter((x) => x !== d.numero)
              : [...dias, d.numero].sort((a, b) => a - b),
          )
        }
        aria-pressed={atende}
        aria-label={d.nome}
        className={cn(
          "min-h-11 min-w-14 rounded-lg border px-3 text-sm font-medium transition-colors",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          atende
            ? "border-primary bg-primary font-semibold text-primary-foreground"
            : "border-border text-muted-foreground hover:bg-secondary/60",
        )}
      >
        {d.curto}
      </button>
    );
  });
}

export function EscolhaDeDias(props: React.ComponentProps<typeof BotoesDosDias>) {
  return (
    <div className="flex flex-wrap gap-2">
      <BotoesDosDias {...props} />
    </div>
  );
}

export function ParTurno({
  rotulo,
  id,
  valor,
  aoMudar,
}: {
  rotulo: string;
  id: string;
  valor: TurnoHorario;
  aoMudar: (v: TurnoHorario) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{rotulo}</p>
      <div className="grid grid-cols-1 gap-4 sm:max-w-sm sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`config-${id}-abre`}>Abre</Label>
          <InputDeTempo
            id={`config-${id}-abre`}
            type="time"
            value={valor.abre}
            onChange={(e) => aoMudar({ ...valor, abre: e.target.value })}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`config-${id}-fecha`}>Fecha</Label>
          <InputDeTempo
            id={`config-${id}-fecha`}
            type="time"
            value={valor.fecha}
            onChange={(e) => aoMudar({ ...valor, fecha: e.target.value })}
            required
          />
        </div>
      </div>
    </div>
  );
}
