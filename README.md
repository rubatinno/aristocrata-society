# Aristocrata Protocol

Sistema operacional de evolução individual dos mentorados da Aristocrata University. Cada mentorado faz um diagnóstico, recebe uma trajetória (Tráfego Direto e/ou Orgânico) e um cronograma semanal montado a partir do catálogo real da University, da disponibilidade declarada e do que já foi concluído. A equipe (superadmin, mentores, especialistas) acompanha, ajusta e aprova avanços de fase.

Status por módulo: `src/lib/nav.ts` (`ready` + `phase`). Fases e pendências: [ROADMAP.md](ROADMAP.md).

## Stack

Next.js 16.4 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS v4 · Zod · motion · cmdk · sonner · lucide-react · Postgres (postgres.js ou PGlite).

Agendamento de mentorias: integração com o mentoria-scheduler (societyagendamentos.app) pela API oficial dele. O scheduler é a fonte de verdade; ver [INTEGRATIONS.md](INTEGRATIONS.md).

Sem Supabase Auth, shadcn/ui, TanStack Query ou Recharts nesta entrega — ver [ARCHITECTURE.md](ARCHITECTURE.md).

## Rodando

Requisitos: Node 20+ e npm.

```bash
npm install
cp .env.example .env.local   # opcional: sem DATABASE_URL usa o banco embutido
```

### Modo normal (porta 3330)

```bash
npm run dev
```

- Sem `DATABASE_URL`: Postgres embutido (PGlite) em `.data/pglite`.
- Com `DATABASE_URL`: qualquer Postgres 15+ (Supabase, Neon, local).
- As migrations de `db/migrations` são aplicadas automaticamente na primeira requisição.
- Primeiro acesso: abra `http://localhost:3330/setup` para criar o superadministrador. A tela só existe enquanto não houver nenhum superadmin; depois redireciona para `/login`.
- Mentorados e equipe entram por convite (link de uso único, 7 dias). Sem e-mail configurado, o link aparece no painel para o admin copiar.

### Modo demonstração (porta 3331)

```bash
npm run dev:demo
```

`APP_ENV=demo` usa um banco separado (`.data/pglite-demo`, ignora `DATABASE_URL`) e popula dados fictícios na primeira subida (`src/lib/demo/seed.ts`): perfis marcados `is_demo`, catálogo rotulado "Demonstração" (não são aulas reais da University) e protocolos já gerados. A tela de login lista as contas.

Senha de todas as contas: `demo-protocol-2026` (`src/lib/demo/accounts.ts`).

| E-mail | Perfil |
|---|---|
| admin@demo.protocol | Superadmin + mentor |
| mentora@demo.protocol | Mentora |
| iniciante.direto@demo.protocol | Iniciante · tráfego direto |
| iniciante.organico@demo.protocol | Iniciante · orgânico |
| validado@demo.protocol | Oferta validada |
| escala@demo.protocol | Em escala |
| pouco.tempo@demo.protocol | Pouco tempo disponível |
| novo@demo.protocol | Primeiro acesso (sem diagnóstico) |

Para recomeçar a demo do zero, apague `.data/pglite-demo`.

### Outros scripts

```bash
npm test          # 21 testes: planner (tests/planner.test.ts) + isolamento RLS (tests/rls.test.ts)
npm run typecheck # tsc --noEmit
npm run db:check  # aplica as migrations num PGlite em memória e confere a estrutura inicial
npm run build && npm start
```

Migrations e seed da demo rodam no boot do app; não há script separado para eles.

### Produção

- `DATABASE_URL` é **obrigatória** no deploy. O PGlite grava em `.data/` e não funciona em sistema de arquivos somente leitura (serverless).
- As migrations são lidas do disco no boot; `next.config.ts` inclui `db/migrations/**` no bundle (`outputFileTracingIncludes`). Várias instâncias subindo juntas são serializadas por `pg_advisory_xact_lock`.
- Defina `APP_URL` com o domínio público (links de convite e redefinição).
- Agendamento: `SCHEDULER_API_URL` e `SCHEDULER_API_KEY` (só no servidor). Sem elas, as telas de agendamento mostram que a integração não está configurada.

## Estrutura

```
db/migrations/          SQL versionado (schema, RLS, estrutura inicial)
src/proxy.ts            barreira otimista: sem cookie, rotas privadas vão para /login
src/app/(auth)/         login, setup, convite, esqueci/redefinir senha
src/app/onboarding/     diagnóstico em etapas + geração do primeiro protocolo
src/app/app/            área do mentorado (visão geral, trajetória, rotina, tarefas, aulas,
                        habilidades, agendar, mentorias, perfil, disponibilidade)
src/app/admin/          área da equipe (visão geral, mentorados + detalhe, equipe, catálogo,
                        trajetórias, competências, integrações, logs)
src/components/ui/      primitivos do design system + gráficos (charts.tsx)
src/components/shell/   layout, navegação, paleta de comandos (⌘K)
src/lib/auth/           senha (scrypt), sessões, tokens, rate limit
src/lib/db/             cliente (postgres.js | PGlite), asUser/sys, migrations
src/lib/engine/         planner determinístico + validatePlan (sem banco, sem IA)
src/lib/protocol/       versões do protocolo e gravação dos blocos
src/lib/university/     contrato UniversityProvider + importação JSON/CSV
src/lib/scheduler/      cliente da API do mentoria-scheduler, espelho das chamadas na rotina
src/lib/demo/           contas e seed da demonstração
tests/                  planner e RLS (node:test via tsx; RLS roda as migrations reais em PGlite)
```

## Documentação

- [ARCHITECTURE.md](ARCHITECTURE.md) — camadas e decisões
- [DATABASE.md](DATABASE.md) — tabelas e RLS
- [SECURITY.md](SECURITY.md) — autenticação, RLS, headers, LGPD
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) — tokens e componentes
- [INTEGRATIONS.md](INTEGRATIONS.md) — status de cada integração
- [UNIVERSITY_INTEGRATION.md](UNIVERSITY_INTEGRATION.md) — contrato e formato de importação
- [AI_PROTOCOL.md](AI_PROTOCOL.md) — desenho da camada de IA (planejada)
- [ROADMAP.md](ROADMAP.md) — fases e critérios de aceite
