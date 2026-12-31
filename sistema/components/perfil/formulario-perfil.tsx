"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";

import { salvarFoto, salvarPerfil } from "@/app/(sistema)/perfil/acoes";
import { Alerta } from "@/components/ui/alerta";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Campo } from "@/components/ui/campo";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  BUCKET_DOS_BARBEIROS,
  FOTO_ORIGINAL_MAX,
  TIPOS_DE_FOTO,
  reduzirFoto,
} from "@/lib/barbearia/foto";
import { limparInstagram } from "@/lib/barbearia/tipos";
import type { BarbeiroDaSessao } from "@/lib/conta";
import { mascararTelefone, sanitizarNome } from "@/lib/formato";
import { chaves } from "@/lib/query";
import { criarClienteNavegador } from "@/lib/supabase/cliente";

const SEM_REDE = "Não consegui falar com o servidor. Tente de novo.";

export function FormularioPerfil({ barbeiro }: { barbeiro: BarbeiroDaSessao }) {
  const { avisar } = useToast();
  const clienteQuery = useQueryClient();
  const arquivoRef = useRef<HTMLInputElement>(null);

  const [nome, setNome] = useState(barbeiro.nome);
  const [telefone, setTelefone] = useState(mascararTelefone(barbeiro.telefone));
  const [instagram, setInstagram] = useState(
    barbeiro.instagram ? `@${barbeiro.instagram}` : "",
  );
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erroDaFoto, setErroDaFoto] = useState<string | null>(null);
  const [mudandoFoto, setMudandoFoto] = useState(false);

  /** O nome e a foto também aparecem na Agenda. */
  function atualizarEquipe() {
    return clienteQuery.invalidateQueries({ queryKey: chaves.barbearia.barbeiros });
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setSalvando(true);
    try {
      const r = await salvarPerfil({ nome, telefone, instagram });
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      // Quem colou o link do perfil vê o @ que ficou gravado.
      const usuario = limparInstagram(instagram);
      setInstagram(usuario ? `@${usuario}` : "");
      avisar({ tom: "sucesso", titulo: "Perfil salvo" });
      await atualizarEquipe();
    } catch (causa) {
      console.error("[BARBOS] salvar perfil:", causa);
      setErro(SEM_REDE);
    } finally {
      setSalvando(false);
    }
  }

  async function mudarFoto(arquivo: File | null) {
    setErroDaFoto(null);
    if (arquivo && !TIPOS_DE_FOTO.includes(arquivo.type)) {
      setErroDaFoto("Escolha uma foto JPG, PNG ou WEBP.");
      return;
    }
    if (arquivo && arquivo.size > FOTO_ORIGINAL_MAX) {
      setErroDaFoto("Essa foto passa de 15 MB. Escolha uma menor.");
      return;
    }

    setMudandoFoto(true);
    try {
      let caminho: string | null = null;
      if (arquivo) {
        let reduzida: Blob;
        try {
          reduzida = await reduzirFoto(arquivo);
        } catch (causa) {
          console.error("[BARBOS] ler a foto:", causa);
          setErroDaFoto("Não consegui abrir essa imagem. Escolha outra.");
          return;
        }
        caminho = `${barbeiro.id}/${crypto.randomUUID()}.jpg`;
        const { error } = await criarClienteNavegador()
          .storage.from(BUCKET_DOS_BARBEIROS)
          .upload(caminho, reduzida, {
            contentType: "image/jpeg",
            cacheControl: "31536000",
          });
        if (error) {
          console.error("[BARBOS] enviar foto:", error.message);
          setErroDaFoto("Não consegui enviar a foto. Tente de novo.");
          return;
        }
      }
      const r = await salvarFoto(caminho);
      if (!r.ok) {
        setErroDaFoto(r.erro);
        return;
      }
      avisar({ tom: "sucesso", titulo: arquivo ? "Foto atualizada" : "Foto removida" });
      await atualizarEquipe();
    } catch (causa) {
      console.error("[BARBOS] mudar foto:", causa);
      setErroDaFoto(SEM_REDE);
    } finally {
      setMudandoFoto(false);
      if (arquivoRef.current) arquivoRef.current.value = "";
    }
  }

  return (
    <>
      <section
        aria-label="Foto"
        className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-center gap-4">
          <Avatar nome={barbeiro.nome} foto={barbeiro.foto} tamanho="grande" />
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              JPG, PNG ou WEBP de até 15 MB. Aparece para os clientes no link de
              agendamento. Sem foto, fica a primeira letra do seu nome.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                ref={arquivoRef}
                type="file"
                accept={TIPOS_DE_FOTO.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-label="Arquivo da foto"
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  if (arquivo) void mudarFoto(arquivo);
                }}
              />
              <Button
                type="button"
                variant="outline"
                disabled={mudandoFoto}
                onClick={() => arquivoRef.current?.click()}
              >
                {mudandoFoto ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                {barbeiro.foto ? "Trocar foto" : "Adicionar foto"}
              </Button>
              {barbeiro.foto ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={mudandoFoto}
                  onClick={() => mudarFoto(null)}
                >
                  <Trash2 />
                  Remover foto
                </Button>
              ) : null}
            </div>
          </div>
        </div>
        {erroDaFoto ? <Alerta>{erroDaFoto}</Alerta> : null}
      </section>

      <form
        onSubmit={salvar}
        noValidate
        className="flex flex-col gap-5 rounded-lg border border-border bg-card p-4"
      >
        <Campo rotulo="Nome">
          <Input
            autoComplete="name"
            maxLength={80}
            required
            value={nome}
            onChange={(e) => setNome(sanitizarNome(e.target.value))}
          />
        </Campo>
        <Campo
          rotulo="Telefone"
          ajuda="É neste WhatsApp que o cliente avisa você depois de marcar pelo link."
        >
          <Input
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            required
            value={telefone}
            onChange={(e) => setTelefone(mascararTelefone(e.target.value))}
          />
        </Campo>
        <Campo rotulo="Instagram" opcional>
          <Input
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={80}
            value={instagram}
            onChange={(e) => setInstagram(e.target.value)}
            placeholder="@usuario"
          />
        </Campo>
        <Campo rotulo="E-mail de acesso" ajuda="É com ele que você entra. Não muda por aqui.">
          <Input type="email" value={barbeiro.email} readOnly className="bg-muted" />
        </Campo>
        {erro ? <Alerta>{erro}</Alerta> : null}
        <Button type="submit" size="lg" disabled={salvando} className="sm:self-start">
          {salvando ? <Loader2 className="animate-spin" /> : null}
          Salvar perfil
        </Button>
      </form>
    </>
  );
}
