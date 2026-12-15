import type { Metadata } from "next";

import { Documento, LinkDoTexto, Lista, Responsavel, Secao } from "@/components/legal/texto";
import { moeda } from "@/lib/formato";
import { VERSAO_TERMOS } from "@/lib/legal/documentos";
import { PLANOS } from "@/lib/pagamento/planos";

export const metadata: Metadata = {
  title: "Termos de Uso",
  description: "As regras de uso do BARBOS, o sistema de gestão para barbearias.",
};

const INDICE = [
  { id: "aceite", titulo: "Quem somos e o aceite" },
  { id: "servico", titulo: "O que é o BARBOS" },
  { id: "conta", titulo: "Sua conta" },
  { id: "pagamento", titulo: "Planos e pagamento" },
  { id: "atraso", titulo: "Vencimento e atraso" },
  { id: "cancelamento", titulo: "Cancelamento e devolução" },
  { id: "uso", titulo: "O que não pode" },
  { id: "dados", titulo: "Dados dos seus clientes" },
  { id: "publico", titulo: "Agendamento e loja públicos" },
  { id: "disponibilidade", titulo: "Suporte e disponibilidade" },
  { id: "propriedade", titulo: "De quem é o quê" },
  { id: "responsabilidade", titulo: "Responsabilidade" },
  { id: "fim", titulo: "Fim da conta" },
  { id: "mudancas", titulo: "Mudanças nestes termos" },
  { id: "lei", titulo: "Lei e foro" },
] as const;

/**
 * Cada regra daqui descreve o que o sistema FAZ (tolerância de 7 dias,
 * bloqueio só das telas privadas, e assim por diante). Mudou a regra no
 * código, muda o texto, e a data em `lib/legal/documentos.ts`.
 *
 * Os preços vêm de `PLANOS`, que é o que o Asaas cobra.
 */
export default function TermosPage() {
  const secao = (id: (typeof INDICE)[number]["id"]) => ({ id, indice: INDICE });

  return (
    <Documento
      titulo="Termos de Uso"
      versao={VERSAO_TERMOS}
      indice={INDICE}
      resumo={
        <p>
          Este é o contrato entre a sua barbearia e o BARBOS. Você o aceita ao
          criar a conta. O tratamento de dados pessoais está na{" "}
          <LinkDoTexto href="/privacidade">Política de Privacidade</LinkDoTexto>,
          que faz parte dele.
        </p>
      }
    >
      <Secao {...secao("aceite")}>
        <Responsavel />
        <p>
          Nestes termos, <strong>BARBOS</strong> (ou “nós”) é quem oferece o
          sistema, e <strong>barbearia</strong> (ou “você”) é quem cria a conta.
        </p>
        <p>
          Ao marcar a caixa de aceite no cadastro, você declara que leu estes
          termos, que tem 18 anos ou mais e que pode assumir compromissos em
          nome da barbearia. Guardamos a versão aceita, a data e a hora.
        </p>
      </Secao>

      <Secao {...secao("servico")}>
        <p>
          O BARBOS é um sistema de gestão para barbearias, usado pelo navegador:
          agenda, serviços, equipe, clientes, estoque, vendas, painel de
          resultados e páginas públicas de agendamento e de loja.
        </p>
        <p>
          O sistema ajuda a organizar a operação. Ele não substitui
          contabilidade, emissão de nota fiscal nem obrigação trabalhista ou
          sanitária da barbearia.
        </p>
      </Secao>

      <Secao {...secao("conta")}>
        <Lista>
          <li>Cada conta é de uma barbearia, com um e-mail e uma senha.</li>
          <li>
            A senha é usada por toda a equipe. Você escolhe com quem a divide e
            responde pelo que for feito com ela.
          </li>
          <li>
            Troque a senha quando alguém sair da equipe, e avise a gente se
            desconfiar de uso indevido.
          </li>
          <li>As informações do cadastro precisam ser verdadeiras e atuais.</li>
          <li>
            O convite vale só para o e-mail convidado e não pode ser repassado.
          </li>
        </Lista>
      </Secao>

      <Secao {...secao("pagamento")}>
        <p>O acesso depende de um plano ativo. Hoje os planos são:</p>
        <Lista>
          <li>
            <strong>Mensal:</strong> {moeda(PLANOS.mensal.centavos)} por mês,
            cobrados automaticamente no cartão até você cancelar.
          </li>
          <li>
            <strong>Anual no cartão:</strong>{" "}
            {moeda(PLANOS["anual-cartao"].centavos)}, à vista ou em até{" "}
            {PLANOS["anual-cartao"].parcelas} vezes, por 12 meses de acesso.
          </li>
          <li>
            <strong>Anual no PIX:</strong> {moeda(PLANOS["anual-pix"].centavos)}{" "}
            à vista, por 12 meses de acesso.
          </li>
          <li>
            <strong>Liberado pelo BARBOS:</strong> acesso concedido por convite
            ou acordo, pelo prazo combinado. No convite, o prazo conta da
            criação da conta.
          </li>
        </Lista>
        <p>
          O pagamento acontece na página do Asaas, a empresa que processa as
          cobranças. Não recebemos nem guardamos o número completo do seu
          cartão. A conta é liberada quando o Asaas confirma o pagamento.
        </p>
        <p>
          O preço pode mudar. No plano mensal, avisamos com pelo menos 30 dias
          de antecedência, e você pode cancelar antes. No plano anual, o valor
          pago vale até o fim dos 12 meses.
        </p>
      </Secao>

      <Secao {...secao("atraso")}>
        <Lista>
          <li>
            <strong>Mensal:</strong> se a mensalidade não for paga, o acesso
            continua por 7 dias depois do vencimento e então é pausado.
          </li>
          <li>
            <strong>Anual:</strong> não renova sozinho. O acesso é pausado no
            fim dos 12 meses, até a escolha de um novo plano.
          </li>
          <li>
            <strong>Liberado pelo BARBOS:</strong> o acesso é pausado no fim do
            prazo combinado.
          </li>
          <li>
            Pagamento estornado ou contestado também pode pausar o acesso.
          </li>
        </Lista>
        <p>
          Com o acesso pausado, as telas do sistema ficam fechadas, mas os dados
          continuam guardados e <strong>a página pública de agendamento
          continua funcionando</strong>. O acesso volta quando um novo pagamento
          é confirmado.
        </p>
      </Secao>

      <Secao {...secao("cancelamento")}>
        <p>
          Você pode cancelar quando quiser, pelo e-mail ou pelo WhatsApp do
          começo deste documento.
        </p>
        <Lista>
          <li>
            <strong>Até 7 dias da contratação:</strong> quando o Código de
            Defesa do Consumidor se aplica, você pode desistir e receber de
            volta o que pagou (art. 49).
          </li>
          <li>
            <strong>Mensal, depois disso:</strong> paramos as próximas
            cobranças, e o acesso segue até o fim do período já pago.
          </li>
          <li>
            <strong>Anual, depois disso:</strong> o acesso segue até o fim dos
            12 meses. Não há devolução proporcional, salvo quando a lei mandar.
          </li>
        </Lista>
      </Secao>

      <Secao {...secao("uso")}>
        <p>Ao usar o BARBOS, você concorda em não:</p>
        <Lista>
          <li>usar o sistema para algo ilegal ou para enganar alguém;</li>
          <li>tentar acessar dados de outra barbearia ou burlar a segurança;</li>
          <li>
            copiar, revender ou alugar o sistema, ou tirar dele os dados de
            forma automatizada sem autorização;
          </li>
          <li>
            sobrecarregar o serviço de propósito ou enviar conteúdo malicioso;
          </li>
          <li>
            registrar dados pessoais sensíveis de clientes (saúde, religião,
            biometria) nas observações ou em qualquer campo.
          </li>
        </Lista>
      </Secao>

      <Secao {...secao("dados")}>
        <p>
          Os dados dos clientes e da equipe que você registra são tratados em
          nome da sua barbearia. Na Lei Geral de Proteção de Dados (LGPD), a
          barbearia é a <strong>controladora</strong> e o BARBOS é o{" "}
          <strong>operador</strong>. Isso quer dizer que:
        </p>
        <Lista>
          <li>
            tratamos esses dados só para prestar o serviço, seguindo estes
            termos e as suas instruções;
          </li>
          <li>não vendemos esses dados nem os usamos para anunciar;</li>
          <li>
            usamos fornecedores para hospedar e operar o sistema, listados na{" "}
            <LinkDoTexto href="/privacidade#fornecedores">
              Política de Privacidade
            </LinkDoTexto>
            ;
          </li>
          <li>
            se houver um incidente de segurança com os seus dados, avisamos você
            sem demora;
          </li>
          <li>
            ajudamos a atender pedidos dos seus clientes sobre os dados deles.
          </li>
        </Lista>
        <p>
          A barbearia responde por ter motivo legal para registrar os dados, por
          mantê-los corretos e por informar os próprios clientes.
        </p>
      </Secao>

      <Secao {...secao("publico")}>
        <p>
          O link de agendamento e a loja são páginas da sua barbearia. Quem tem
          o endereço consegue abrir. Elas mostram o nome e o telefone da
          barbearia, os barbeiros com o telefone cadastrado, os serviços, os
          produtos com preço e os horários ocupados, sem o nome de quem marcou.
        </p>
        <p>
          O atendimento e a venda são entre a barbearia e o cliente dela. O
          BARBOS não recebe esse pagamento e não participa da entrega, da
          qualidade, da troca nem da devolução.
        </p>
      </Secao>

      <Secao {...secao("disponibilidade")}>
        <p>
          O plano inclui suporte 24h, pelo WhatsApp. Trabalhamos para manter o
          sistema no ar, mas ele depende de internet e de fornecedores, e pode
          parar por falha ou manutenção. Quando der para prever, avisamos pelas
          notificações do sistema.
        </p>
        <p>
          O sistema evolui: telas e recursos podem ser incluídos, alterados ou
          retirados.
        </p>
      </Secao>

      <Secao {...secao("propriedade")}>
        <p>
          O sistema, a marca BARBOS, o código e as telas são do BARBOS. A
          assinatura dá direito de uso enquanto o plano estiver ativo, sem
          transferir nenhum desses direitos.
        </p>
        <p>
          Os dados que você registra são da sua barbearia. Você pode pedir uma
          cópia pelo e-mail ou pelo WhatsApp.
        </p>
      </Secao>

      <Secao {...secao("responsabilidade")}>
        <p>
          O BARBOS responde pelos danos que causar, na forma da lei. Dentro do
          que ela permite, não respondemos por:
        </p>
        <Lista>
          <li>informação errada registrada pela barbearia ou pela equipe;</li>
          <li>uso da conta por quem recebeu a senha de você;</li>
          <li>
            falta do cliente, remarcação ou negociação entre a barbearia e o
            cliente;
          </li>
          <li>falha de internet, de aparelho ou de força maior.</li>
        </Lista>
        <p>
          Nada aqui retira direito que a lei garante e que não pode ser
          dispensado em contrato.
        </p>
      </Secao>

      <Secao {...secao("fim")}>
        <p>
          Você pode pedir o encerramento da conta quando quiser. Podemos
          suspender ou encerrar a conta que descumprir estes termos, avisando
          antes, a menos que seja preciso agir na hora para proteger o sistema
          ou outras pessoas.
        </p>
        <p>
          Antes de apagar, você pode pedir uma cópia dos seus dados. O que é
          apagado e o que a lei manda guardar está na{" "}
          <LinkDoTexto href="/privacidade#prazo">
            Política de Privacidade
          </LinkDoTexto>
          .
        </p>
      </Secao>

      <Secao {...secao("mudancas")}>
        <p>
          Podemos atualizar estes termos. A versão em vigor fica sempre nesta
          página, com a data. Mudança importante é avisada pelas notificações do
          sistema antes de valer, e quem não concordar pode cancelar.
        </p>
      </Secao>

      <Secao {...secao("lei")}>
        <p>
          Vale a lei brasileira. O foro é o que a lei define, inclusive o do seu
          domicílio quando o Código de Defesa do Consumidor se aplicar. Antes
          disso, fale com a gente: quase tudo se resolve numa conversa.
        </p>
      </Secao>
    </Documento>
  );
}
