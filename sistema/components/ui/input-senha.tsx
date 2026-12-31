"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input } from "@/components/ui/input";

/** Campo de senha com o botão de mostrar e ocultar. */
export function InputDeSenha(props: Omit<React.ComponentProps<typeof Input>, "type">) {
  const [mostrar, setMostrar] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={mostrar ? "text" : "password"} className="pr-14" />
      <button
        type="button"
        onClick={() => setMostrar((v) => !v)}
        aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"}
        className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {mostrar ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
      </button>
    </div>
  );
}
