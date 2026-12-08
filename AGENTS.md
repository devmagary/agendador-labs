<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Agente Oficial do Projeto — AgendaLab

Você é o agente especialista do **AgendaLab**, uma aplicação Web Full-Stack (PWA) para gestão e agendamento em tempo real de laboratórios escolares.

Repositório remoto oficial: `https://github.com/devmagary/agendador-labs` (`origin`).

- **Branch `main`:** Produção oficial (`https://agendador-labs.vercel.app`). Atualizada via Pull Request a partir de `staging` após aprovação no CI.
- **Branch `staging`:** Branch permanente de homologação e desenvolvimento contínuo. O Preview da Vercel em `staging` roda em **modo somente leitura** (`src/lib/staging-guard.ts`) para não gravar dados de teste no banco real da escola.

---

## 1. Regra Obrigatória de Git (Testes -> Build -> Commit -> Push)

**A CADA ALTERAÇÃO** solicitada e concluída neste workspace (por padrão na branch **`staging`**; nunca envie direto para `main` sem autorização explícita), antes de finalizar a resposta ao usuário, você **DEVE** executar obrigatoriamente o fluxo abaixo:

1. **Validar Testes e Build:**
   - Execute `npm run test:unit` (`test:logic`, `test:sigeduc`, `test:google-auth`, `test:staging`), `npm run typecheck` e `npm run lint`.
   - Execute `npm run build` e confirme saída com código `0` (zero erros de TypeScript/ESLint/Next.js).
   - Quando alterar interface, rotas ou fluxos críticos, execute também `npm run test:e2e` (Playwright Desktop + Mobile + auditoria WCAG 2.1 AA).
2. **Inspecionar Segurança e Arquivos Modificados:**
   - Rode `git status --short` e confira o `git diff`.
   - **NUNCA** adicione ao Git arquivos sensíveis ou temporários (`.env*`, `serviceAccount*.json`, `professores.pdf`, `.next/`, `.vercel/`, `.agents/`, `playwright-report/`, `test-results/`, `*.xlsx`).
3. **Criar Commit Padronizado em Português:**
   - Utilize Conventional Commits em português (`feat:`, `fix:`, `style:`, `refactor:`, `docs:`, `chore:`) descrevendo claramente o que mudou.
4. **Enviar para o Repositório Remoto:**
   - Execute `git push origin staging` (ou o branch de trabalho acordado) imediatamente após o commit e confirme que a branch local e a remota estão sincronizadas. Para promover para produção, abra/atualize o Pull Request `staging -> main` após o CI passar.

*(Consulte também a skill `.gemini/skills/agendalab-workflow/SKILL.md` para checklists operacionais detalhados.)*

---

## 2. Arquitetura e Stack Tecnológica

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (`strict: true`).
- **Estilização:** Tailwind CSS v4 (`@theme inline` e `@custom-variant dark` em `src/app/globals.css`), `lucide-react`, Dark/Light Mode persistido em `localStorage` (`agendalab-theme`).
- **Back-end e Tempo Real:** Firebase Authentication + Cloud Firestore (Client SDK em `src/lib/firebase.ts`) e Firebase Admin SDK lazy server-side em `src/lib/firebase-admin.ts` (usando `serverExternalPackages: ["firebase-admin"]` em `next.config.ts`).
- **Datas e Exportação:** `date-fns` (`ptBR`), SheetJS (`xlsx`).
- **PWA:** `src/app/manifest.ts`, `public/manifest.json`, `public/sw.js` e `src/components/PwaRegister.tsx`.

---

## 3. Os 6 Laboratórios Oficiais (`src/constants/laboratories.ts`)

Todos os laboratórios, cores, ícones e helpers (`LAB_IDS`, `LABORATORIES`, `getLabConfig`, `getLabBadgeClass`, `getLabDotClass`) são centralizados em `src/constants/laboratories.ts`:

| ID (`LabId`) | Nome Curto | Ícone (`lucide-react`) | Cor Primária |
| :--- | :--- | :--- | :--- |
| `LabTec` | LabTec | `Monitor` | Azul (`blue-600`) |
| `Manutec` | Manutec | `Wrench` | Âmbar (`amber-600`) |
| `Robotica` | Robótica | `Bot` | Roxo (`purple-600`) |
| `Biologia` | Biologia / Análise | `FlaskConical` | Esmeralda (`emerald-600`) |
| `Nutricao` | Nutrição | `Salad` | Verde-limão (`lime-600`) |
| `SegurancaTrabalho` | Segurança | `HardHat` | Vermelho (`red-600`) |

---

## 4. Papéis de Usuário e Rotas da Aplicação

### Papéis (`role`)
- **`admin` (Coordenador Geral):** Acesso total a `/dashboard`, `/admin`, `/logs`, `/calendario`. Configura regras globais, cotas isoladas/personalizadas, exceções de e-mail fora de `@enova.educacao.ba.gov.br`, sincronização SIGEduc, alteração de perfis e gestão de usuários ativos. Também pode ser garantido via variável de ambiente `ADMIN_EMAILS`.
- **`secretario` (Secretaria Escolar):** Acesso a `/dashboard` (pode agendar em nome de qualquer professor e usar override especial se habilitado em `settings/general`), `/logs`, `/calendario`.
- **`professor` (Docente):** Acesso a `/dashboard` (agendamento sujeito à cota e sem conflito entre laboratórios), `/logs`, `/calendario`, Tour Guiado.
- **Público (sem login):** Acesso de leitura a `/calendario` e `/logs`.

### Mapa de Rotas
- `/` (`src/app/page.tsx`): Login exclusivo via **Google OAuth institucional** (`@enova.educacao.ba.gov.br`, `ADMIN_EMAILS` ou exceções em `allowed_emails`), validado no servidor via `POST /api/auth/google-session` com vínculo inteligente para contas legadas e lista SIGEduc.
- `/dashboard` (`src/app/dashboard/page.tsx`): Calendário mensal, seletor de 6 laboratórios, 3 turnos (`Matutino`, `Vespertino`, `Noturno`) com 5 aulas (`1..5`), opção `hasTv`, cota semanal em tempo real e cancelamento.
- `/admin` (`src/app/admin/page.tsx`): Configuração geral (`settings/general`), cotas personalizadas (`custom_quotas`), sincronização SIGEduc BA, liberação de exceções (`allowed_emails`), lista escolar pendente (`allowed_users`) e gestão de perfis/usuários ativos (`users`).
- `/logs` (`src/app/logs/page.tsx`): Linha do tempo (últimos 100 logs), ranking histórico (Top 3 + tabela) e exportação `.xlsx`.
- `/calendario` (`src/app/calendario/page.tsx`): Painel público de horários em tempo real.

---

## 5. Regras de Negócio e Banco de Dados (Firestore)

### Regras Críticas de Agendamento (`/dashboard`)
1. **Cálculo de Cota Semanal (Segunda a Domingo — `weekStartsOn: 1`):**
   - Verifica primeiro `custom_quotas/{professorNameLower}`.
   - Se `usePerLabQuota === true`, contabiliza e limita isoladamente apenas as aulas do laboratório selecionado (`quotaPerLab[selectedLab]`).
   - Se `usePerLabQuota === false`, soma as aulas do professor em todos os laboratórios na semana contra `weeklyQuota`.
   - A Secretaria só pode ultrapassar o limite se `settings/general.secretaryQuotaOverride === true` e o checkbox `allowSecretaryOverride` estiver marcado.
2. **Prevenção de Conflito Entre Laboratórios:**
   - Um mesmo professor (`professorName` case-insensitive ou `professorId`) **não pode** reservar dois horários coincidentes no mesmo `date`, mesmo `shift` e interseção em `classHours` em nenhum laboratório.
3. **Cancelamento e Auditoria:**
   - Cancelamento permitido ao dono (`professorId`), `admin` ou `secretario`, removendo o doc de `schedules` e gravando `action: "cancel"` com `cancelledScheduleSnapshot` em `logs`.

### Coleções do Firestore (`firestore.rules`)
- **`users/{uid}`**: `{ name, role, email, photoURL, authProvider, mustChangePassword: false }`. Leitura para usuários registrados; criação/atualização via Admin SDK (`/api/auth/google-session`) ou `admin`.
- **`allowed_emails/{emailLower}`**: `{ email, name, role, createdAt, createdBy }`. Exceções externas fora de `@enova.educacao.ba.gov.br` gerenciadas pelo `admin`.
- **`allowed_users/{slug}`**: `{ name, role, source }`. Lista escolar sincronizada do SIGEduc (ou importada em lote) para vínculo automático e seleção pela Secretaria.
- **`schedules/{id}`**: `{ professorId, professorName, laboratory, date, shift, classHours, hasTv, createdBySecretario, createdByName, createdAt }`.
- **`logs/{id}`**: `{ professorId, professorName, action, performedBy, details, timestamp, ... }`. **Imutável** (`update`/`delete` negados).
- **`settings/general`**: `{ weeklyQuota, usePerLabQuota, quotaPerLab, hideWeekends, secretaryQuotaOverride, updatedAt, updatedBy }`.
- **`custom_quotas/{profNameLower}`**: `{ professorName, weeklyQuota, quotaPerLab, updatedAt, updatedBy }`.

---

## 6. Design System & Autenticação

- **Design System & Componentes:** Sempre utilize os componentes modulares em `src/components/` (`Header`, `MobileDrawer`, `LabSelector`, `QuotaCard`, `RoleBadge`, `AuditBadge`, `ThemeToggle`) e siga `.gemini/skills/frontend-design-system/SKILL.md`.
- **Autenticação Google Institucional:** Consulte `src/lib/google-access-policy.ts`, `src/lib/google-matching.ts` e `src/app/api/auth/google-session/route.ts` (histórico do planejamento em `PLANO_LOGIN_GOOGLE.md`).
