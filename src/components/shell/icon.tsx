import {
  Award, BellRing, Briefcase, CalendarDays, CalendarPlus, Clock, Coins, FileBarChart, FolderOpen, Gem,
  GraduationCap, Inbox, LayoutDashboard, Library, LineChart, ListChecks, MessageSquareText, NotebookPen,
  Plug, Radar, Route, ScrollText, ShieldCheck, Sparkles, Timer, UserRound, Users, Video, Circle, ListOrdered, ClipboardList, Clock3, PanelLeft,
  type LucideProps,
} from "lucide-react";

const MAP = {
  Award, BellRing, Briefcase, CalendarDays, CalendarPlus, Clock, Coins, FileBarChart, FolderOpen, Gem,
  GraduationCap, Inbox, LayoutDashboard, Library, LineChart, ListChecks, MessageSquareText, NotebookPen,
  Plug, Radar, Route, ScrollText, ShieldCheck, Sparkles, Timer, UserRound, Users, Video, ListOrdered, ClipboardList, Clock3, PanelLeft,
};

export function NavIcon({ name, ...props }: { name: string } & LucideProps) {
  const Cmp = MAP[name as keyof typeof MAP] ?? Circle;
  return <Cmp {...props} />;
}
