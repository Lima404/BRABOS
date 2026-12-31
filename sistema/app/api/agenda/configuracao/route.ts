import { NextResponse } from "next/server";

import { obterConfiguracaoCompleta } from "@/lib/agenda/repositorio";

/**
 * GET /api/agenda/configuracao
 *
 * Configuração, cardápio, folgas e o horário de cada barbeiro numa chamada
 * só: a tela precisa de tudo junto e muda junto (salvar um serviço reordena
 * a legenda; marcar uma folga sombreia um dia do calendário).
 */
export async function GET() {
  return NextResponse.json(await obterConfiguracaoCompleta());
}
