# Design system

Tema escuro único (`color-scheme: dark`). Tokens declarados em `@theme` no `src/app/globals.css` (Tailwind v4): cada `--color-x` vira utilitário `bg-x`, `text-x`, `border-x`.

## Tokens

### Superfícies e linhas
Fundo ardósia (slate), não preto puro.

| Token | Valor | Uso |
|---|---|---|
| `bg` | `#13161c` | fundo da página |
| `bg-2` | `#161a21` | campos, poços |
| `surface` | `#1a1e26` | cards |
| `elevated` | `#20252e` | dialogs, botão secundário, tooltips, toasts |
| `hover` | `#262b35` | hover |
| `line` | `#272c36` | bordas |
| `line-soft` | `#1f242d` | divisórias internas |

### Texto
| Token | Valor | Uso |
|---|---|---|
| `fg` | `#f4f4f5` | texto principal |
| `fg-2` | `#9ba2ae` | secundário |
| `fg-3` | `#6b7280` | rótulos, dicas, desabilitado |

### Dourado (acento)
| Token | Valor |
|---|---|
| `gold` | `#c8ac70` |
| `gold-deep` | `#b49a60` |
| `gold-light` | `#e2d0a5` |
| `gold-ghost` | `rgb(200 172 112 / 0.1)` |

### Estado
| Token | Valor | Ghost (fundo) |
|---|---|---|
| `ok` | `#6c927c` | `ok-ghost` 14% |
| `bad` | `#ce6262` | `bad-ghost` 13% |
| `info` | `#6f8fbf` | `info-ghost` 14% |
| `review` | `#9a83c4` | `review-ghost` 14% |

### Tipografia
- `font-sans`: Plus Jakarta Sans (texto e UI), com `ss01`/`cv11`.
- `font-mono`: Geist Mono (atalhos, valores técnicos).
- `font-serif`: Cormorant Garamond 500/600, só na marca ("ARISTOCRATA") e em títulos de marca.
- Classe `.num`: números tabulares para métricas.

### Raios e movimento
- Raios grandes: `radius-sm` 6px · `radius-md` 10px · `radius-lg` 14px · `radius-xl` 18px · `radius-2xl` 22px. Cards `rounded-2xl`, botões e campos `rounded-xl`, badges em pílula (`rounded-full`).
- `ease-out-soft` `cubic-bezier(0.22, 1, 0.36, 1)`; animações `fade-in` (180ms), `rise` (220ms), `shimmer` (skeleton).
- `prefers-reduced-motion: reduce` reduz animações e transições a 1ms.

### Utilitários globais
`.skeleton` (carregamento), `input[type=range].range` (trilho dourado via `--fill`), seleção de texto dourada a 28%, `:focus-visible` com contorno dourado de 1px, scrollbar fina.

## Componentes (`src/components/ui`)

`primitives.tsx`:

| Componente | Notas |
|---|---|
| `Button` / `buttonClass(variant, size)` | variantes `primary` (dourado sólido, texto `#14171d`), `secondary`, `outline`, `ghost`, `danger`; tamanhos `sm` (32px), `md` (40px), `lg` (48px), `icon`. Use `buttonClass` em `<Link>`. |
| `Input`, `Textarea`, `Select`, `inputClass` | foco com borda dourada 60% |
| `Label`, `Field` | `Field` mostra `error` (vermelho) ou `hint` |
| `Card`, `CardHeader` | `CardHeader` aceita título, descrição, ícone e ação |
| `Badge` | tons `neutral`, `gold`, `ok`, `bad`, `info`, `review` |
| `Progress` | barra fina, tom `gold` ou `ok`, com `role="progressbar"` |
| `Skeleton`, `EmptyState`, `PageHeader`, `Stat`, `Tooltip`, `Kbd`, `Avatar` | `Stat accent` usa `gold-light` |

`charts.tsx` (SVG puro, sem biblioteca):

| Componente | Notas |
|---|---|
| `Donut` | anel de 0–100%, tom `gold` ou `ok`; `null` mostra "—". Usado nos KPIs de progresso e execução da visão geral do aluno. |
| `LineArea` | linha com área em gradiente dourado, valores 0–100, `null` vira lacuna; destaca o último valor em etiqueta `gold-light`. |

`dialog.tsx`: `Dialog` modal (fecha com Esc e clique fora, trava o scroll do body; vira bottom sheet no mobile; `wide` para 760px).

Outros: `components/shell/app-shell.tsx` (sidebar recolhível com item ativo em pílula dourada sólida, breadcrumbs, notificações, paleta ⌘K com cmdk), `components/brand/logo.tsx` (brasão + wordmark), `components/student/block-ui.tsx` (cores por tipo de bloco). Toasts com sonner, configurados no `layout.tsx`.

## Regras

1. **Dourado com parcimônia.** Sólido (`bg-gold`, texto `#14171d`) só em: item ativo da navegação, ação primária da tela (um `primary` por contexto), dia selecionado e no máximo um card de KPI de destaque por tela (ex.: o primeiro KPI da visão geral do admin). Fora disso, dourado é acento: progresso, gráficos, prioridade alta, aula no cronograma, foco, marca. Não use em blocos de texto nem em vários cards ou CTAs concorrentes.
2. Estados usam os tons `ok`/`bad`/`info`/`review`, sempre com o fundo `-ghost` correspondente e borda a ~30%, nunca cor saturada chapada.
3. Hierarquia de texto só com `fg` → `fg-2` → `fg-3`; não criar cinzas novos.
4. Cores do cronograma por tipo de bloco: aula = gold, execução/pesquisa = ok, revisão/análise = review, entrega = gold-deep, reunião = info, pessoal/descanso = fg-3.
5. Módulo não entregue aparece desabilitado com o selo da fase (`F4`, `F5`…), nunca como botão sem ação (`nav.ts`).
6. Toda lista tem `EmptyState` explicando o próximo passo; carregamento usa `Skeleton`/`loading.tsx`.
7. Movimento curto (≤ 220ms) e respeitando `prefers-reduced-motion`.
8. Sem valores de cor soltos em componentes novos: adicionar token em `globals.css` se faltar.
