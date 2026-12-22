# Arquitetura

## Camadas

```
Navegador
  │  cookie httpOnly ap_session
  ▼
src/proxy.ts ── sem cookie em /app, /admin, /onboarding → /login (checagem otimista)
  ▼
Páginas (Server Components) e Server Actions
  │  requireUser / requireStudent / requireStaff / requireAdmin  (src/lib/auth/session.ts)
  │  validação de entrada com Zod
  ▼
Serviços de domínio
  │  protocol/service.ts   monta a entrada do planner a partir do banco e grava versões
  │  university/import.ts  importa o catálogo
  │  notifications, audit
  ▼
Motor puro: engine/planner.ts  (generatePlan + validatePlan, sem I/O)
  ▼
src/lib/db/client.ts
  │  asUser(userId, fn) → transação + `set local role app_user` + app.user_id  → RLS ativo
  │  sys(fn)            → dono do schema, ignora RLS (só auth e sistema)
  ▼
Postgres: postgres.js (DATABASE_URL) ou PGlite (.data/)
```

A autorização acontece em três pontos: o proxy (só presença do cookie), os guards no servidor (papel e estado do onboarding) e o RLS no banco, que é a barreira final.

## Decisões

### Autenticação própria em vez de Supabase Auth (desvio do briefing)
`src/lib/auth`: senha com scrypt, tabela `sessions` (guarda o sha256 do token), cookie httpOnly `ap_session`, tokens de convite e redefinição de uso único, rate limit persistido no banco.
**Motivo:** roda em qualquer Postgres (Supabase, Neon, local) e sobe localmente sem credenciais externas. O RLS usa `app.uid()` (lido de `app.user_id`), e não `auth.uid()`, pelo mesmo motivo. Migrar para um provedor gerenciado no futuro exige trocar `session.ts` e a origem de `app.user_id`; as policies não mudam.

### Dois drivers, mesma SQL
`DATABASE_URL` → postgres.js (`prepare: false`, compatível com poolers). Sem ela → PGlite (Postgres em WASM) em `.data/pglite`. O PGlite é single-connection, então o cliente serializa transações. **Motivo:** desenvolvimento e demonstração sem infraestrutura, sem divergência de dialeto.

### Migrations no boot
`src/lib/db/migrate.ts` aplica em ordem os arquivos de `db/migrations` que não estão em `schema_migrations`, cada um em transação. Sem ferramenta de migration externa.

### Ambiente de demonstração isolado
`APP_ENV=demo` força PGlite em `.data/pglite-demo` (ignora `DATABASE_URL`) e roda `seedDemoIfEmpty`. Os dados são marcados `is_demo` e o catálogo é rotulado como fictício. As contas demo não existem fora desse banco.

### Motor determinístico primeiro, IA depois
`generatePlan` é uma função pura: recebe diagnóstico, catálogo, progresso e blocos travados e devolve blocos com justificativa (`rationale`). `validatePlan` verifica de forma independente: aula existe no catálogo, não foi concluída, pré-requisitos respeitados, dentro da janela e do período, sem conflito, sem passar a carga diária. **Motivo:** o protocolo funciona sem IA, é testável (`npm test`) e serve de fallback. A camada de IA (fase 5) não foi implementada; o desenho está em [AI_PROTOCOL.md](AI_PROTOCOL.md).

### Protocolo versionado
`regenerateProtocol` cria uma nova `protocol_versions` (a anterior vira `superseded`), guarda o snapshot da entrada e apaga só blocos futuros `planned`/`rescheduled`, não travados e de origem `system`/`ai`. Blocos concluídos, em andamento, travados ou criados por mentor/aluno são preservados e entram no planner como compromissos fixos.

### Catálogo nunca inventado
As tabelas da University nascem vazias. O catálogo entra por importação JSON/CSV, cadastro manual ou, no futuro, por um adaptador sobre `UniversityProvider`. Nenhum endpoint da University é presumido. Ver [UNIVERSITY_INTEGRATION.md](UNIVERSITY_INTEGRATION.md).

### Agendamento delegado ao mentoria-scheduler
O Protocol não reimplementa agenda, planos nem créditos: consome a API oficial do scheduler (`src/lib/scheduler`), que continua a única fonte de verdade. Localmente só fica um espelho das chamadas confirmadas como blocos `meeting` travados (`external_ref`), para o planner desviar. **Motivo:** evitar duas bases de agendamento divergindo.

### Produção exige Postgres externo
PGlite grava em `.data/`, o que não funciona em FS somente leitura (serverless). Em deploy, `DATABASE_URL` é obrigatória; as migrations vão no bundle via `outputFileTracingIncludes` e são serializadas por advisory lock.

### Segredos só em variáveis de ambiente
`integration_connections.config` guarda configuração não sensível. Tokens e chaves ficam em env.

### UI sem biblioteca de componentes (desvio do briefing)
Primitivos próprios em `src/components/ui` sobre Tailwind v4, em vez de shadcn/ui. Dados vêm de Server Components e Server Actions com `revalidatePath`, sem TanStack Query. Gráficos (donut, linha com área, barras da semana) são SVG próprio em `src/components/ui/charts.tsx`, sem Recharts. **Motivo:** menos dependências no núcleo. Podem entrar quando houver telas que justifiquem (relatórios, fase 5).

## Papéis

`app_role`: `superadmin`, `mentor`, `specialist`, `student`. Uma pessoa pode ter vários (ex.: superadmin + mentor). Equipe vê os alunos atribuídos em `mentor_assignments`; superadmin vê tudo. `homeFor()` decide o destino após o login: equipe sem papel de aluno → `/admin`; aluno sem diagnóstico → `/onboarding`; aluno → `/app`.
