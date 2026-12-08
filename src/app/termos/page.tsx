import type { Metadata } from "next";
import { LegalPageShell } from "@/components/LegalPageShell";

export const metadata: Metadata = {
  title: "Termos de Uso • AgendaLab",
  description:
    "Termos de Uso do AgendaLab — Regras de utilização do sistema de agendamento de laboratórios do CETEP Recôncavo II Alberto Torres.",
};

export default function TermosPage() {
  return (
    <LegalPageShell
      badge="Documento Institucional"
      title="Termos de Uso"
      subtitle="Condições e responsabilidades para utilização da plataforma de agendamento de laboratórios AgendaLab."
      lastUpdated="08 de dezembro de 2026"
      activePage="termos"
    >
      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          1. Aceitação e Finalidade
        </h2>
        <p>
          Ao acessar ou autenticar-se no <strong>AgendaLab</strong>, o usuário concorda com estes
          Termos de Uso. A plataforma destina-se exclusivamente ao planejamento pedagógico, reserva
          e acompanhamento dos laboratórios escolares do{" "}
          <strong>CETEP Recôncavo II Alberto Torres</strong>.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          2. Elegibilidade e Acesso Institucional
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            O login é permitido apenas para contas Google institucionais da rede estadual (
            <code>@enova.educacao.ba.gov.br</code>) ou contas Google externas previamente
            cadastradas em caráter de exceção pela Coordenação Geral.
          </li>
          <li>
            As rotas públicas (<code>/calendario</code> e <code>/logs</code>) permitem consulta aos
            horários e registros operacionais sem necessidade de autenticação.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          3. Regras de Agendamento e Conduta
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            Cada docente deve respeitar a cota semanal vigente (global ou por laboratório) definida
            pela Coordenação, salvo autorizações excepcionais registradas pela Secretaria Escolar.
          </li>
          <li>
            Não é permitido realizar agendamentos simultâneos para o mesmo docente em laboratórios
            distintos no mesmo horário.
          </li>
          <li>
            Em caso de imprevisto ou não utilização do espaço, o responsável deve cancelar sua
            reserva com antecedência pelo painel para liberar o horário a outros professores.
          </li>
        </ul>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          4. Auditoria e Administração
        </h2>
        <p>
          Todas as operações de criação e cancelamento de reservas, bem como alterações
          administrativas de cotas, exceções de e-mail e perfis, geram registros automáticos de
          auditoria no histórico do sistema para controle da gestão escolar. A Coordenação Geral
          pode ajustar perfis, suspender acessos em caráter de exceção ou reorganizar reservas em
          casos de necessidade pedagógica ou manutenção técnica dos laboratórios.
        </p>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-bold text-gray-900 dark:text-white">
          5. Disponibilidade e Atualizações
        </h2>
        <p>
          O AgendaLab é mantido continuamente para apoiar a rotina escolar, podendo passar por
          manutenções programadas ou atualizações destes Termos de Uso conforme demandas
          administrativas da instituição. Dúvidas ou solicitações devem ser tratadas com a
          Coordenação Geral do CETEP Recôncavo II Alberto Torres.
        </p>
      </section>
    </LegalPageShell>
  );
}
