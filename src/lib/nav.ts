/**
 * Navegação. `ready: false` = módulo previsto mas ainda não entregue:
 * aparece desabilitado com a fase prevista, nunca como botão sem ação.
 */
export interface NavItem {
  label: string;
  href: string;
  icon: string; // nome do ícone Lucide
  ready: boolean;
  phase?: number;
  keywords?: string;
}
export interface NavSection {
  title: string;
  items: NavItem[];
}

export const STUDENT_NAV: NavSection[] = [
  {
    title: "Centro de comando",
    items: [
      { label: "Visão geral", href: "/app", icon: "LayoutDashboard", ready: true, keywords: "hoje missões dashboard" },
      { label: "Minha trajetória", href: "/app/trajetoria", icon: "Route", ready: true, keywords: "fases roadmap" },
      { label: "Minha rotina", href: "/app/rotina", icon: "CalendarDays", ready: true, keywords: "calendário semana cronograma" },
      { label: "Minhas tarefas", href: "/app/tarefas", icon: "ListChecks", ready: true, keywords: "todo pendências" },
      { label: "Minhas aulas", href: "/app/aulas", icon: "GraduationCap", ready: true, keywords: "university catálogo" },
    ],
  },
  {
    title: "Operação",
    items: [
      { label: "Minhas ofertas", href: "/app/operacoes", icon: "Briefcase", ready: true },
      { label: "Modo foco", href: "/app/foco", icon: "Timer", ready: true, keywords: "pomodoro cronômetro foco deep work" },
      { label: "Anotações", href: "/app/notas", icon: "NotebookPen", ready: true },
    ],
  },
  {
    title: "Mentoria",
    items: [
      { label: "Agendar chamada", href: "/app/agendar", icon: "CalendarPlus", ready: true, keywords: "mentoria horário" },
      { label: "Minhas mentorias", href: "/app/mentorias", icon: "Video", ready: true, keywords: "chamadas reuniões" },
      { label: "Documentos", href: "/app/documentos", icon: "FolderOpen", ready: true },
      { label: "Anotações da mentoria", href: "/app/anotacoes", icon: "NotebookPen", ready: true, keywords: "notas mentor compartilhadas" },
      { label: "Progresso", href: "/app/progresso", icon: "ListChecks", ready: true, keywords: "metas tarefas etapas" },
      { label: "Produtos e criativos", href: "/app/produtos", icon: "Briefcase", ready: true, keywords: "anúncios vendas drive" },
      { label: "Aulas da mentoria", href: "/app/aulas-mentoria", icon: "GraduationCap", ready: true, keywords: "módulos vídeo" },
    ],
  },
  {
    title: "Evolução",
    items: [
      { label: "Minhas habilidades", href: "/app/habilidades", icon: "Radar", ready: true, keywords: "competências radar" },
      { label: "Conquistas", href: "/app/conquistas", icon: "Award", ready: true },
      { label: "Relatórios", href: "/app/relatorios", icon: "FileBarChart", ready: true },
    ],
  },
  {
    title: "Configurações",
    items: [
      { label: "Meu perfil", href: "/app/perfil", icon: "UserRound", ready: true, keywords: "conta senha" },
    ],
  },
];

export const ADMIN_NAV: NavSection[] = [
  {
    title: "Gestão",
    items: [
      { label: "Visão geral", href: "/admin", icon: "LayoutDashboard", ready: true },
      { label: "Mentorados", href: "/admin/mentorados", icon: "Users", ready: true, keywords: "alunos" },
      { label: "Equipe", href: "/admin/equipe", icon: "ShieldCheck", ready: true, keywords: "mentores especialistas" },
      { label: "Planos de mentoria", href: "/admin/planos", icon: "Gem", ready: true },
    ],
  },
  {
    title: "Acompanhamento",
    items: [
      { label: "Alertas", href: "/admin/alertas", icon: "BellRing", ready: true },
      { label: "Entregas", href: "/admin/entregas", icon: "Inbox", ready: true },
      { label: "Relatórios", href: "/admin/relatorios", icon: "FileBarChart", ready: true },
    ],
  },
  {
    title: "Agendamentos",
    items: [
      { label: "Agenda", href: "/admin/calendario", icon: "CalendarDays", ready: true },
      { label: "Disponibilidade", href: "/admin/disponibilidade", icon: "Clock", ready: true },
      { label: "Society", href: "/admin/society", icon: "Video", ready: true, keywords: "ao vivo link chamada encontro banner" },
    ],
  },
  {
    title: "Mentoria",
    items: [
      { label: "Aprovações", href: "/admin/aprovacoes", icon: "ShieldCheck", ready: true, keywords: "convite cargo ver como" },
      { label: "Membros", href: "/admin/membros", icon: "Users", ready: true, keywords: "senha acesso links resumo anotações metas" },
      { label: "Chamadas gerais", href: "/admin/chamadas", icon: "Video", ready: true },
      { label: "Discord", href: "/admin/discord", icon: "MessageSquareText", ready: true },
      { label: "Produtos", href: "/admin/produtos", icon: "Briefcase", ready: true, keywords: "ofertas criativos" },
      { label: "Aulas da mentoria", href: "/admin/aulas-mentoria", icon: "GraduationCap", ready: true },
      { label: "Gestão", href: "/admin/gestao", icon: "Radar", ready: true, keywords: "engajamento vencidos inativos" },
      { label: "Financeiro", href: "/admin/financeiro", icon: "Coins", ready: true },
      { label: "Controle", href: "/admin/controle", icon: "ListChecks", ready: true, keywords: "pagamentos mentores" },
      { label: "Configurações", href: "/admin/configuracoes", icon: "UserRound", ready: true, keywords: "perfil senha link modo mentor" },
    ],
  },
  {
    title: "Conhecimento",
    items: [
      { label: "Catálogo University", href: "/admin/catalogo", icon: "Library", ready: true, keywords: "aulas importar" },
      { label: "Trajetórias", href: "/admin/trajetorias", icon: "Route", ready: true, keywords: "fases" },
      { label: "Competências", href: "/admin/competencias", icon: "Radar", ready: true, keywords: "skills" },
    ],
  },
  {
    title: "Personalização",
    items: [
      { label: "Etapas da rotina", href: "/admin/personalizacao/etapas", icon: "ListOrdered", ready: true, keywords: "trilha sequência defasagem aulas" },
      { label: "Diagnóstico", href: "/admin/personalizacao/diagnostico", icon: "ClipboardList", ready: true, keywords: "questionário onboarding opções" },
      { label: "Rotina padrão", href: "/admin/personalizacao/rotina", icon: "Clock3", ready: true, keywords: "horas por dia disponibilidade" },
      { label: "Menu do mentorado", href: "/admin/personalizacao/menu", icon: "PanelLeft", ready: true, keywords: "abas navegação" },
    ],
  },
  {
    title: "Sistema",
    items: [
      { label: "Integrações", href: "/admin/integracoes", icon: "Plug", ready: true, keywords: "university google ia" },
      { label: "Logs", href: "/admin/logs", icon: "ScrollText", ready: true, keywords: "auditoria" },
    ],
  },
];
