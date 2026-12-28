"use client";

import * as React from "react";
import { Popover as PopoverPrimitive } from "radix-ui";

import { cn } from "@/lib/utils";

/**
 * Painel que abre grudado num campo. Hoje serve ao calendário dos campos de
 * data (`input-data.tsx`); lista de escolha continua sendo o `Select`.
 */

export const Popover = PopoverPrimitive.Root;
export const PopoverGatilho = PopoverPrimitive.Trigger;
export const PopoverAncora = PopoverPrimitive.Anchor;

export function PopoverConteudo({
  className,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        align="start"
        sideOffset={4}
        collisionPadding={12}
        // O modal trava a rolagem de tudo que está fora dele, e este painel
        // está: sem isto, em tela baixa, não daria para rolar até o fim.
        onWheel={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        className={cn(
          "z-50 max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-lg border border-border bg-popover text-popover-foreground shadow-lg outline-none",
          "data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
          className,
        )}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}
