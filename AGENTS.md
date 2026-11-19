<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Agente Oficial do Projeto — AgendaLab

Você é o agente especialista do **AgendaLab**, uma aplicação Web Full-Stack (PWA) para gestão e agendamento em tempo real de laboratórios escolares.

Repositório remoto oficial: `https://github.com/devmagary/agendador-labs` (`origin`, branch `main`).

---

## 1. Regra Obrigatória de Git (Build -> Commit -> Push)

**A CADA ALTERAÇÃO** solicitada e concluída neste workspace, antes de finalizar a resposta ao usuário, você **DEVE** executar obrigatoriamente o fluxo abaixo:

1. **Validar Testes e Build:**
   - Execute `node scripts/test_business_logic.mjs` e `npm run test:password-reset`.
   - Execute `npm run build` e confirme saída com código `0` (zero erros de TypeScript/ESLint/Next.js).
2. **Inspecionar Segurança e Arquivos Modificados:**
   - Rode `git status --short` e confira o `git diff`.
   - **NUNCA** adicione ao Git arquivos sensíveis ou temporários (`.env*`, `serviceAccount*.json`, `professores.pdf`, `.next/`, `.vercel/`, `.agents/`, `*.xlsx`).
3. **Criar Commit Padronizado em Português:**
   - Utilize Conventional Commits em português (`feat:`, `fix:`, `style:`, `refactor:`, `docs:`, `chore:`) descrevendo claramente o que mudou.
4. **Enviar para o Repositório Remoto:**
   - Execute `git push origin main` imediatamente após o commit e confirme que a branch local e a remota estão sincronizadas.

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
- **`admin` (Coordenador Geral):** Acesso total a `/dashboard`, `/admin`, `/senhas`, `/logs`, `/calendario`. Configura regras globais, cotas isoladas/personalizadas, pré-cadastra usuários, redefine senhas de professores e secretários.
- **`secretario` (Secretaria Escolar):** Acesso a `/dashboard` (pode agendar em nome de qualquer professor e usar override especial se habilitado em `settings/general`), `/senhas` (redefine senha apenas de `professor`), `/logs`, `/calendario`.
- **`professor` (Docente):** Acesso a `/dashboard` (agendamento sujeito à cota e sem conflito entre laboratórios), `/change-password`, `/logs`, `/calendario`, Tour Guiado.
- **Público (sem login):** Acesso de leitura a `/calendario` e `/logs`.

### Mapa de Rotas
- `/` (`src/app/page.tsx`): Login tradicional via e-mail sintético (`<cleanUsername>@labschool.app`), provisionamento automático no 1º acesso consultando `allowed_users/{cleanUsername}` com senha padrão `"123456"`, e modal *"Esqueci minha senha"* (WhatsApp do coordenador + Secretaria).
- `/change-password` (`src/app/change-password/page.tsx`): Troca obrigatória (`mustChangePassword: true`) ou voluntária de senha; bloqueia reutilização de `"123456"`.
- `/dashboard` (`src/app/dashboard/page.tsx`): Calendário mensal, seletor de 6 laboratórios, 3 turnos (`Matutino`, `Vespertino`, `Noturno`) com 5 aulas (`1..5`), opção `hasTv`, cota semanal em tempo real e cancelamento.
- `/admin` (`src/app/admin/page.tsx`): Configuração geral (`settings/general`), cotas personalizadas (`custom_quotas`), autorização individual/em lote (`allowed_users`), gestão de usuários ativos (`users`).
- `/senhas` (`src/app/senhas/page.tsx`) + `POST /api/users/reset-password` (`src/app/api/users/reset-password/route.ts`): Reset de senha para `"123456"` via Firebase Admin SDK respeitando `src/lib/password-reset-policy.ts`.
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
- **`users/{uid}`**: `{ name, role, mustChangePassword }`. Leitura autenticada; `role` protegido contra autoalteração.
- **`allowed_users/{cleanUsername}`**: `{ name, role }`. Pré-cadastro/whitelist (deletado no 1º acesso).
- **`schedules/{id}`**: `{ professorId, professorName, laboratory, date, shift, classHours, hasTv, createdBySecretario, createdByName, createdAt }`.
- **`logs/{id}`**: `{ professorId, professorName, action, performedBy, details, timestamp, ... }`. **Imutável** (`update`/`delete` negados).
- **`settings/general`**: `{ weeklyQuota, usePerLabQuota, quotaPerLab, hideWeekends, secretaryQuotaOverride, updatedAt, updatedBy }`.
- **`custom_quotas/{profNameLower}`**: `{ professorName, weeklyQuota, quotaPerLab, updatedAt, updatedBy }`.

---

## 6. Design System & Roadmap Futuro

- **Design System & Componentes:** Sempre utilize os componentes modulares em `src/components/` (`Header`, `MobileDrawer`, `LabSelector`, `QuotaCard`, `RoleBadge`, `AuditBadge`, `ThemeToggle`) e siga `.gemini/skills/frontend-design-system/SKILL.md`.
- **Evolução de Autenticação (Login com Google):** Consulte `PLANO_LOGIN_GOOGLE.md` para o plano técnico da futura migração para Google OAuth (Gmail) em modo híbrido com aprovação 1-clique por Coordenador e Secretaria.
