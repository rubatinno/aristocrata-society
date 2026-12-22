# Integração com a Aristocrata University

O Protocol não hospeda vídeos nem inventa aulas. Ele precisa de um **catálogo** (aulas com duração, trajetória, competências e pré-requisitos) para montar o cronograma e, idealmente, do **progresso** do aluno na University.

## Aristocrata University 2027 (ativo desde 29/11/2026)

A grade vem de `GET https://app.aristocratauniversity.com.br/api/area/campus` (sessão por cookie): campus → graus → disciplinas → aulas `{ id, titulo, duracao (segundos), breve }`. Adaptador em `src/lib/university/aristocrata-catalog.ts` (mapeamento puro, testado em `tests/university.test.ts`) e `aristocrata.ts` (leitura ao vivo).

- **Sincronizar:** botão "Sincronizar University" em `/admin/catalogo`. Ao vivo quando `UNIVERSITY_EMAIL` e `UNIVERSITY_PASSWORD` (conta de serviço) estão no servidor; sem elas, usa a leitura salva em `data/university-campus-snapshot.json`. Opção de refazer o cronograma de todos.
- **Aulas `breve`** (anunciadas, sem vídeo) entram como rascunho e não vão para o cronograma até o vídeo sair.
- **Link da aula:** `https://app.aristocratauniversity.com.br/#/aula/<id>`.
- **O que cada disciplina resolve** vive em `CAMPUS_META` (nível, trajetória, competências, etiquetas `dif:*`, `tem:*`, `meta:*`, `midia`, `baixo-custo`, `pratica`, `essencial`) e `LESSON_META` (ajuste por aula). Disciplina nova sem classificação entra com a etiqueta `nao-classificada` e o teste falha, para não passar despercebida.
- **Sequência da mentoria (`TRILHA_MENTORIA`, definida em 30/11/2026):** Introdução → Criação de oferta (Mecanismo único, Promessa) → Mineração (Spy, Palavras-chave, Lendo anúncio escalado, Rastreando, Forja e Copiloto) → Escolha da oferta → Modelagem → Criativos → Configuração das contas. Sai nessa ordem para todo mundo; só sai da frente o que o mentorado marcou que já tem (vira revisão no fim). Depois da sequência, o motor ordena o resto por mentorado (diagnóstico, autoavaliação, estrutura, objetivo, orçamento, textos livres).
- **Pré-requisitos:** seguem a sequência da mentoria dentro de cada disciplina; fora dela, a ordem oficial da disciplina; Iniciação antes de tudo.
- **Falta:** progresso do aluno (a API só devolve o da sessão logada). Precisa de uma rota de serviço na University, por e-mail do aluno.

Além disso, o catálogo aceita **importação JSON/CSV** ou **cadastro manual**.

## Contrato (`src/lib/university/provider.ts`)

```ts
interface UniversityProvider {
  readonly method: "api" | "webhook" | "database" | "json" | "csv" | "manual";
  fetchCatalog(since?: Date): Promise<ImportRow[]>;          // catálogo completo ou incremental
  fetchProgress?(since?: Date): Promise<LessonProgressEvent[]>;
  lessonUrl(externalLessonId: string): string | null;         // link da aula na University
}

interface LessonProgressEvent {
  externalStudentId: string;   // vínculo por e-mail ou SSO (a definir)
  externalLessonId: string;
  status: "started" | "completed";
  percent: number;
  secondsStudied?: number;
  completedAt?: string;        // ISO 8601
}
```

Qualquer adaptador futuro (REST, webhook, leitura de banco autorizada) deve devolver `ImportRow[]`, o mesmo formato da importação abaixo, e passar pelo mesmo `importCatalog()`. Nenhum endpoint está presumido no código.

`universityStatus(method)` alimenta a tela de Integrações: `json`/`csv`/`manual` contam como configurados; `api`/`database`/`webhook` ficam "não configurado" mesmo com variáveis definidas, até o adaptador existir.

## Formato canônico de importação (`src/lib/university/import.ts`)

Validado com Zod. Grava com **upsert por `external_id`**: reimportar o mesmo arquivo atualiza as aulas, não duplica. Limite de 2 MB por arquivo. Cada importação gera um registro em `integration_sync_logs` (`success` ou `partial`, com contagem de criadas/atualizadas e até 200 erros) e uma entrada em `audit_logs`.

| Campo | Tipo | Obrigatório | Padrão | Regras |
|---|---|---|---|---|
| `external_id` | texto | sim | — | até 120 caracteres; único no arquivo |
| `title` | texto | sim | — | 2–240 |
| `duration_minutes` | inteiro | sim | — | 1–600 |
| `description` | texto | não | — | até 4000 |
| `url` | texto | não | — | precisa começar com `https://` |
| `difficulty` | enum | não | `iniciante` | `iniciante`, `intermediario`, `avancado` |
| `tracks` | lista | não | `[]` | `direct`, `organic`; vazio = vale para as duas |
| `skills` | lista | não | `[]` | slugs de competências existentes (ex.: `mineracao`, `copywriting`); slug desconhecido é ignorado com aviso |
| `tags` | lista | não | `[]` | até 60 caracteres cada |
| `prerequisites` | lista | não | `[]` | `external_id` de outras aulas (do mesmo arquivo ou já no catálogo) |
| `objectives` | lista | não | `[]` | até 300 caracteres cada |
| `priority` | inteiro | não | `3` | 1 (mais importante) a 5 |
| `status` | enum | não | `published` | `draft`, `published`, `archived`; só `published` entra no cronograma |
| `graduation`, `campus`, `subject`, `module` | texto | não | — | hierarquia por nome; criada se não existir. Com qualquer um preenchido e sem `module`, usa o módulo "Geral". |
| `order` | inteiro | não | `0` | posição dentro do módulo |
| `transcript` | texto | não | — | até 500.000 caracteres; reimportação sem transcrição mantém a anterior |
| `updated_at` | texto (data ISO) | não | — | data de atualização na origem |

Competências iniciais: `mineracao`, `modelagem`, `criacao-produto`, `copywriting`, `criativos`, `trafego-pago`, `trafego-organico`, `analise-metricas`, `escala`, `gestao-operacional`.

### JSON

Um array de aulas, ou um objeto `{ "lessons": [...] }`.

```json
{
  "lessons": [
    {
      "external_id": "univ-1001",
      "title": "Onde encontrar ofertas escaladas",
      "duration_minutes": 34,
      "url": "https://university.exemplo/aulas/1001",
      "difficulty": "iniciante",
      "tracks": ["direct"],
      "skills": ["mineracao"],
      "tags": ["biblioteca de anúncios"],
      "objectives": ["Identificar sinais de escala em ofertas ativas"],
      "priority": 2,
      "graduation": "Graduação Tráfego Direto",
      "campus": "Campus Fundamentos",
      "subject": "Mineração",
      "module": "Módulo 1",
      "order": 1
    },
    {
      "external_id": "univ-1002",
      "title": "Validação de oportunidade antes de modelar",
      "duration_minutes": 41,
      "difficulty": "intermediario",
      "tracks": ["direct"],
      "skills": ["mineracao"],
      "prerequisites": ["univ-1001"],
      "subject": "Mineração",
      "module": "Módulo 1",
      "order": 2
    }
  ]
}
```

### CSV

- Primeira linha = cabeçalho com os nomes dos campos (minúsculas).
- Separador `,` ou `;`. Aspas duplas para campos com separador ou quebra de linha (`""` escapa aspas).
- Campos de lista (`tracks`, `skills`, `tags`, `prerequisites`, `objectives`) separados por `|`.
- Célula vazia = campo ausente (aplica o padrão).

```csv
external_id,title,duration_minutes,difficulty,tracks,skills,prerequisites,priority,subject,module,order,url
univ-1001,Onde encontrar ofertas escaladas,34,iniciante,direct,mineracao,,2,Mineração,Módulo 1,1,https://university.exemplo/aulas/1001
univ-1002,Validação de oportunidade antes de modelar,41,intermediario,direct,mineracao,univ-1001,3,Mineração,Módulo 1,2,
univ-2001,"Estrutura de hook, corpo e CTA",26,iniciante,direct|organic,criativos|copywriting,,3,Copy e criativos,Módulo 1,1,
```

(As URLs acima são ilustrativas.)

### Comportamento

- Linha inválida é rejeitada com mensagem `Linha N: campo motivo`; as válidas são gravadas.
- Pré-requisitos são resolvidos depois de todas as aulas do lote existirem. Pré-requisito inexistente gera aviso e é ignorado.
- A importação não detecta ciclos de pré-requisito (o cadastro manual detecta). O planner nunca agenda uma aula cujos pré-requisitos não podem ser satisfeitos.
- Na reimportação, competências e pré-requisitos da aula são substituídos pelos do arquivo; o módulo só muda se o arquivo informar a hierarquia.

## O que precisamos do time da University

1. **Documentação da API** (ou do banco/exportação): endpoints de catálogo e progresso, paginação, filtro incremental por data, limites de requisição, ambiente de testes.
2. **Credenciais de servidor** para o Protocol: URL base e token com escopo somente leitura. Entram em `UNIVERSITY_API_BASE_URL` e `UNIVERSITY_API_TOKEN`; nunca no banco ou no código.
3. **Webhooks**, se existirem: lista de eventos (aula concluída, progresso, aula publicada/alterada/removida), exemplos reais de payload, método de assinatura (HMAC? qual header?) e política de reenvio. O segredo vai em `UNIVERSITY_WEBHOOK_SECRET`.
4. **Identidade e SSO**: como ligar o aluno da University ao do Protocol (e-mail é suficiente? existe ID estável?). Se houver SSO (OIDC/SAML), metadados do provedor e fluxo esperado.
5. **Modelo do catálogo**: confirmação da hierarquia graduação > campus > disciplina > módulo > aula, IDs estáveis por nível, duração em minutos, como marcar trajetória e pré-requisitos, formato do link direto da aula.
6. **Transcrições e materiais** (opcional, para a fase 5): se podem ser fornecidos e sob quais condições de uso.

Até lá, exportar o catálogo no formato acima e importar pelo painel do admin é o caminho suportado.
