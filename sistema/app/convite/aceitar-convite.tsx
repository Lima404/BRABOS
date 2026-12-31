"use client";

import { useCallback, useEffect, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { LogIn, LogOut, RefreshCw, UserCheck, UserPlus } from "lucide-react";

import {
  abrirConvite,
  aceitarConvite,
  concluirCadastro,
  sairDaOutraConta,
  type ConviteAberto,
  type RespostaDoAceite,
} from "@/app/convite/acoes";
import { Alerta } from "@/components/ui/alerta";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Esqueleto } from "@/components/ui/esqueleto";
import { Input } from "@/components/ui/input";
import { InputDeSenha } from "@/components/ui/input-senha";
import { SENHA_MINIMA } from "@/lib/auth/senha";
import { mascararTelefone, sanitizarNome } from "@/lib/formato";

/** Convite que não abre: o que houve e o que fazer. */
const RECUSAS = {
  invalido: {
    titulo: "Esse convite não existe",
    texto: "Confira se o link veio inteiro. Se continuar, peça um novo à barbearia.",
  },
  expirado: {
    titulo: "Esse convite expirou",
    texto: "O prazo do link terminou. Peça à barbearia para gerar um convite novo.",
  },
  cancelado: {
    titulo: "Esse convite não vale mais",
    texto: "A barbearia cancelou este link ou gerou outro no lugar. Use o mais recente, ou peça um novo a ela.",
  },
  usado: {
    titulo: "Esse convite já foi aceito",
    texto: "Se foi você, é só entrar com o seu e-mail e a sua senha.",
  },
};

/** O código fica depois do `#`: só o navegador enxerga. */
function useCodigo(): string | null {
  return useSyncExternalStore(
    (avisar) => {
      window.addEventListener("hashchange", avisar);
      return () => window.removeEventListener("hashchange", avisar);
    },
    () => window.location.hash.slice(1),
    () => null,
  );
}

export function AceitarConvite() {
  const codigo = useCodigo();
  const [lido, setLido] = useState<{ codigo: string; convite: ConviteAberto } | null>(null);

  const ler = useCallback(async (qual: string) => {
    let convite: ConviteAberto;
    try {
      convite = await abrirConvite(qual);
    } catch (causa) {
      console.error("[BARBOS] abrir convite:", causa);
      convite = { estado: "erro" };
    }
    setLido({ codigo: qual, convite });
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o estado só muda depois da resposta do servidor
    if (codigo !== null) void ler(codigo);
  }, [codigo, ler]);

  if (codigo === null || lido?.codigo !== codigo) {
    return (
      <div role="status" aria-label="Abrindo o convite" className="space-y-4">
        <Esqueleto className="h-7" />
        <Esqueleto className="h-12" />
        <Esqueleto className="h-12" />
      </div>
    );
  }

  const { convite } = lido;
  if (convite.estado === "erro") {
    return (
      <Alerta
        titulo="Não consegui abrir o convite"
        acao={
          <Button variant="outline" onClick={() => ler(codigo)}>
            <RefreshCw />
            Tentar de novo
          </Button>
        }
      >
        O convite continua valendo. Confira a internet e tente de novo.
      </Alerta>
    );
  }
  if (convite.estado !== "valido") {
    const { titulo, texto } = RECUSAS[convite.estado];
    return (
      <div className="space-y-6">
        <div className="space-y-2">
          <h1 className="text-xl font-semibold">{titulo}</h1>
          <p className="text-base text-muted-foreground">{texto}</p>
        </div>
        <Button asChild variant="outline" className="w-full">
          <Link href="/entrar">
            <LogIn />
            Entrar na Barbos
          </Link>
        </Button>
      </div>
    );
  }
  return (
    <Formulario
      key={codigo}
      codigo={codigo}
      convite={convite}
      aoReler={() => ler(codigo)}
    />
  );
}

function Formulario({
  codigo,
  convite,
  aoReler,
}: {
  codigo: string;
  convite: Extract<ConviteAberto, { estado: "valido" }>;
  aoReler: () => Promise<void>;
}) {
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  const jaEntrou = convite.sessao?.toLowerCase() === convite.email;
  const outraConta = convite.sessao !== null && !jaEntrou;
  const criando = !convite.temConta;

  function rodar(acao: () => Promise<RespostaDoAceite | void>, reler = false) {
    setErro(null);
    iniciar(async () => {
      let resposta: RespostaDoAceite | void;
      try {
        resposta = await acao();
      } catch (causa) {
        // O redirecionamento do Next passa por aqui, e não é erro.
        if ((causa as { digest?: string })?.digest?.startsWith("NEXT_REDIRECT")) throw causa;
        console.error("[BARBOS] convite:", causa);
        setErro("Não consegui falar com o servidor. Recarregue a página e tente de novo.");
        return;
      }
      if (resposta) setErro(resposta.erro);
      if (reler || resposta?.reler) await aoReler();
    });
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (criando && senha !== confirmacao) {
      setErro("As duas senhas não são iguais. Digite de novo.");
      return;
    }
    rodar(() =>
      criando
        ? concluirCadastro(codigo, { nome, telefone, senha, confirmacao })
        : aceitarConvite(codigo, {
            nome,
            telefone,
            senha: jaEntrou ? undefined : senha,
          }),
    );
  }

  const cabecalho = (
    <div className="space-y-2">
      <h1 className="text-xl font-semibold">
        {convite.nome ? `Olá, ${convite.nome}!` : "Você recebeu um convite"}
      </h1>
      <p className="text-base text-muted-foreground">
        A <strong className="text-foreground">{convite.barbearia}</strong> convidou você
        para a equipe.{" "}
        {criando
          ? "Crie sua senha para acessar a sua agenda."
          : jaEntrou
            ? "Você já está na sua conta: é só aceitar."
            : "Você já tem conta: entre com a sua senha de sempre."}
      </p>
    </div>
  );

  if (outraConta) {
    return (
      <div className="space-y-6">
        {cabecalho}
        <Alerta tom="aviso" titulo="Você está em outra conta">
          Este navegador está na conta <strong className="break-all">{convite.sessao}</strong>,
          e o convite é de <strong className="break-all">{convite.email}</strong>. Saia
          dela para continuar.
        </Alerta>
        {erro ? <Alerta>{erro}</Alerta> : null}
        <Button
          size="lg"
          className="w-full"
          disabled={enviando}
          onClick={() => rodar(sairDaOutraConta, true)}
        >
          <LogOut />
          {enviando ? "Saindo…" : "Sair e continuar"}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="space-y-5" noValidate>
      {cabecalho}

      {convite.nome ? (
        <Campo rotulo="Nome">
          <Input value={convite.nome} readOnly className="bg-muted" />
        </Campo>
      ) : (
        <>
          <Campo rotulo="Nome">
            <Input
              autoComplete="name"
              maxLength={80}
              required
              value={nome}
              onChange={(e) => setNome(sanitizarNome(e.target.value))}
            />
          </Campo>
          <Campo rotulo="Telefone" ajuda="Quem marca com você pelo link fala neste WhatsApp.">
            <Input
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              required
              value={telefone}
              onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
              placeholder="(11) 98765-4321"
            />
          </Campo>
        </>
      )}

      <Campo rotulo="E-mail" ajuda="O convite é deste e-mail. É com ele que você entra.">
        <Input
          type="email"
          name="email"
          autoComplete="username"
          value={convite.email}
          readOnly
          className="bg-muted"
        />
      </Campo>

      {jaEntrou ? null : (
        <Campo
          rotulo="Senha"
          ajuda={criando ? `Pelo menos ${SENHA_MINIMA} caracteres.` : undefined}
        >
          <InputDeSenha
            autoComplete={criando ? "new-password" : "current-password"}
            required
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
          />
        </Campo>
      )}
      {criando ? (
        <Campo rotulo="Confirmar senha">
          <InputDeSenha
            autoComplete="new-password"
            required
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
          />
        </Campo>
      ) : null}

      {erro ? <Alerta>{erro}</Alerta> : null}

      <Button type="submit" size="lg" className="w-full" disabled={enviando}>
        {criando ? <UserPlus /> : <UserCheck />}
        {criando
          ? enviando
            ? "Concluindo…"
            : "Concluir cadastro"
          : enviando
            ? "Aceitando…"
            : "Aceitar convite"}
      </Button>

      {criando || jaEntrou ? null : (
        <p className="text-center text-sm text-muted-foreground">
          Esqueceu a senha?{" "}
          <Link
            href="/recuperar-senha"
            className="font-semibold text-accent-foreground underline-offset-4 hover:underline"
          >
            Recuperar acesso
          </Link>
          . Depois, abra este link de novo.
        </p>
      )}
    </form>
  );
}
