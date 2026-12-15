"use client";

import { useActionState, useId, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Eye,
  EyeOff,
  FileText,
  MailCheck,
  ShieldCheck,
  UserPlus,
} from "lucide-react";

import { criarConta, type EstadoCadastro } from "@/app/cadastrar/acoes";
import { Button } from "@/components/ui/button";
import { Opcao } from "@/components/ui/campo";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sanitizarNome } from "@/lib/formato";
import { VERSAO_DO_ACEITE } from "@/lib/legal/documentos";

const INICIAL: EstadoCadastro = {};

/**
 * O formulário só aparece com um pedido pago em mãos (ver `page.tsx`). O
 * pedido viaja escondido e o servidor confere de novo antes de criar a conta.
 */
export function FormularioCadastro({
  pedido,
  convite,
}: {
  pedido: string;
  /** Veio de um convite (0048): o e-mail já está decidido. */
  convite?: { email: string; nome: string | null };
}) {
  const [estado, acao, enviando] = useActionState(criarConta, INICIAL);
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [nomeBarbearia, setNomeBarbearia] = useState(convite?.nome ?? "");
  const [aceitou, setAceitou] = useState(false);
  const [faltouAceitar, setFaltouAceitar] = useState(false);
  const idAceite = useId();
  const idNome = useId();
  const idEmail = useId();
  const idSenha = useId();
  const idErro = useId();
  const idDica = useId();
  const idDicaNome = useId();
  const idDicaEmail = useId();

  // Cadastro aceito: a tela vira instrução, não formulário.
  if (estado.enviadoPara) {
    return (
      <div className="space-y-4 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-confirmado-fundo">
          <MailCheck className="size-6 text-confirmado" aria-hidden="true" />
        </span>

        <div className="space-y-2">
          <h2 className="text-lg font-semibold">Confirme seu e-mail</h2>
          <p className="text-sm text-muted-foreground">
            Enviamos um link de confirmação para{" "}
            <strong className="font-semibold text-foreground">
              {estado.enviadoPara}
            </strong>
            . Abra o e-mail e clique no link para ativar a conta.
          </p>
          <p className="text-sm text-muted-foreground">
            Não chegou? Veja no spam ou na lixeira — o e-mail pode levar alguns
            minutos.
          </p>
        </div>

        <Button asChild variant="secondary" size="lg" className="w-full">
          <Link href="/entrar">
            <ArrowLeft />
            Ir para o login
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <form
      action={acao}
      className="space-y-5"
      noValidate
      // Conferido aqui antes de ir ao servidor: a volta do servidor limpa os
      // campos, e a pessoa redigitaria tudo por causa de uma caixa.
      onSubmit={(evento) => {
        if (aceitou) return;
        evento.preventDefault();
        setFaltouAceitar(true);
        document.getElementById(idAceite)?.focus();
      }}
    >
      <input type="hidden" name="pedido" value={pedido} />
      {estado.erro ? (
        <p
          id={idErro}
          role="alert"
          className="flex items-start gap-2 rounded-lg bg-faltou-fundo px-4 py-3 text-sm font-medium text-faltou"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {estado.erro}
        </p>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor={idNome}>Nome da barbearia</Label>
        <Input
          id={idNome}
          name="nomeBarbearia"
          type="text"
          autoComplete="organization"
          required
          maxLength={80}
          value={nomeBarbearia}
          onChange={(e) => setNomeBarbearia(sanitizarNome(e.target.value))}
          aria-describedby={
            estado.erro ? `${idErro} ${idDicaNome}` : idDicaNome
          }
          placeholder="BARBEARIA DO CENTRO"
        />
        <p id={idDicaNome} className="text-sm text-muted-foreground">
          Esse nome vira o endereço da loja pública.
        </p>
      </div>

      <div className="space-y-2">
        <Label htmlFor={idEmail}>E-mail da barbearia</Label>
        <Input
          id={idEmail}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          // `readOnly` e não `disabled`: campo desabilitado não vai no envio.
          readOnly={convite !== undefined}
          defaultValue={convite?.email}
          aria-describedby={
            [estado.erro ? idErro : "", convite ? idDicaEmail : ""]
              .filter(Boolean)
              .join(" ") || undefined
          }
          className={convite ? "bg-muted" : undefined}
          placeholder="contato@suabarbearia.com.br"
        />
        {convite ? (
          <p id={idDicaEmail} className="text-sm text-muted-foreground">
            O convite é deste e-mail. É com ele que você vai entrar.
          </p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label htmlFor={idSenha}>Senha</Label>
        <div className="relative">
          <Input
            id={idSenha}
            name="senha"
            type={mostrarSenha ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            required
            aria-describedby={estado.erro ? `${idErro} ${idDica}` : idDica}
            className="pr-14"
          />
          <button
            type="button"
            onClick={() => setMostrarSenha((v) => !v)}
            aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
            className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {mostrarSenha ? (
              <EyeOff className="size-5" />
            ) : (
              <Eye className="size-5" />
            )}
          </button>
        </div>
        <p id={idDica} className="text-sm text-muted-foreground">
          Pelo menos 8 caracteres. Toda a equipe vai usar essa senha.
        </p>
      </div>

      <div className="space-y-3">
        <Opcao
          htmlFor={idAceite}
          rotulo="Li e aceito os Termos de Uso e a Política de Privacidade"
          controle={
            <Checkbox
              id={idAceite}
              name="aceite"
              value={VERSAO_DO_ACEITE}
              required
              checked={aceitou}
              onCheckedChange={(v) => {
                setAceitou(v === true);
                if (v === true) setFaltouAceitar(false);
              }}
              aria-invalid={faltouAceitar || undefined}
              aria-describedby={faltouAceitar ? `${idAceite}-erro` : undefined}
            />
          }
        />
        {faltouAceitar ? (
          <p
            id={`${idAceite}-erro`}
            role="alert"
            className="flex items-start gap-1.5 text-sm font-medium text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Para criar a conta, marque que leu e aceita.
          </p>
        ) : null}

        {/* Em outra aba: voltar para cá não pode custar o que já foi
            digitado. */}
        <div className="flex flex-col gap-2">
          <Button asChild variant="outline" className="w-full">
            <a href="/termos" target="_blank" rel="noopener">
              <FileText aria-hidden="true" />
              Ler os Termos de Uso
              <span className="sr-only"> (abre em outra aba)</span>
            </a>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <a href="/privacidade" target="_blank" rel="noopener">
              <ShieldCheck aria-hidden="true" />
              Ler a Política de Privacidade
              <span className="sr-only"> (abre em outra aba)</span>
            </a>
          </Button>
        </div>
      </div>

      {/* O único botão âmbar da tela. */}
      <Button type="submit" size="lg" className="w-full" disabled={enviando}>
        <UserPlus />
        {enviando ? "Criando conta…" : "Criar conta"}
      </Button>
    </form>
  );
}
