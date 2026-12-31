import { SUPABASE_URL } from "@/lib/supabase/config";

/** A foto do barbeiro (0052). Bucket público, de nome sorteado. */
export const BUCKET_DOS_BARBEIROS = "barbeiros";

/** O arquivo escolhido. O enviado é bem menor: ver `reduzirFoto`. */
export const FOTO_ORIGINAL_MAX = 15 * 1024 * 1024;
export const TIPOS_DE_FOTO = ["image/jpeg", "image/png", "image/webp"];

export const CAMINHO_DA_FOTO =
  /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg|png)$/;

export function enderecoDaFoto(caminho: string | null | undefined): string | null {
  if (!caminho || !SUPABASE_URL || !CAMINHO_DA_FOTO.test(caminho)) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET_DOS_BARBEIROS}/${caminho}`;
}

/** Sem foto, só a primeira letra do nome: João Silva → J. */
export function inicialDoNome(nome: string): string {
  return ([...nome.trim()][0] ?? "?").toLocaleUpperCase("pt-BR");
}

/** Corta no quadrado do meio e reduz para 512px, no navegador. */
export async function reduzirFoto(arquivo: File): Promise<Blob> {
  const imagem = await createImageBitmap(arquivo);
  try {
    const lado = Math.min(imagem.width, imagem.height);
    const destino = Math.min(lado, 512);
    const tela = document.createElement("canvas");
    tela.width = destino;
    tela.height = destino;
    const pincel = tela.getContext("2d");
    if (!pincel) throw new Error("sem canvas");
    // JPEG não tem transparência: sem o fundo, o PNG vazado sairia preto.
    pincel.fillStyle = "white";
    pincel.fillRect(0, 0, destino, destino);
    pincel.drawImage(
      imagem,
      (imagem.width - lado) / 2, (imagem.height - lado) / 2, lado, lado,
      0, 0, destino, destino,
    );
    return await new Promise((ok, falha) =>
      tela.toBlob((b) => (b ? ok(b) : falha(new Error("sem imagem"))), "image/jpeg", 0.85),
    );
  } finally {
    imagem.close();
  }
}
