import { Esqueleto, TelaCarregando } from "@/components/ui/esqueleto";

export default function Carregando() {
  return (
    <TelaCarregando titulo="Meu perfil" className="mx-auto max-w-xl gap-6">
      <Esqueleto className="h-32" />
      <Esqueleto className="h-80" />
    </TelaCarregando>
  );
}
