/**
 * Seed do ambiente de demonstração. Só roda com APP_ENV=demo, num banco
 * separado (.data/pglite-demo). Pessoas são fictícias (is_demo = true); o catálogo
 * é a grade real da Aristocrata University 2027.
 */
import type { Driver, Tx } from "@/lib/db/client";
import { hashPassword } from "@/lib/auth/crypto";
import { regenerateProtocol } from "@/lib/protocol/service";
import { DEMO_PASSWORD } from "./accounts";
import { campusToRows, snapshotPayload } from "@/lib/university/aristocrata";
import { importCatalog } from "@/lib/university/import";
import { seedScheduler } from "./scheduler-seed";

type Week = { enabled: boolean; start: number; end: number }[];
const nights = (from = 19, to = 22, days = [1, 2, 3, 4, 5]): Week =>
  Array.from({ length: 7 }, (_, i) => ({ enabled: days.includes(i), start: from * 60, end: to * 60 }));

/** Catálogo do demo = grade real da Aristocrata University 2027 (leitura salva em data/). */
async function catalog(tx: Tx, adminId: string) {
  const { rows } = campusToRows(snapshotPayload());
  await importCatalog(tx, rows, "api", adminId, []);
  // Fase 1 de cada trajetória: a Iniciação é obrigatória.
  await tx.q(
    `insert into phase_lessons (phase_id, lesson_id, requirement)
     select p.id, l.id, 'mandatory' from learning_phases p cross join university_lessons l
      where p.sort = 1 and l.status = 'published' and 'campus:iniciacao' = any(l.tags)
     on conflict do nothing`,
  );
  await tx.q(`update integration_connections set status = 'configured', method = 'api', config = '{"source":"Aristocrata University 2027"}' where provider = 'university'`);
}

interface Persona {
  email: string; name: string; track: string; experience: string; difficulties: string[]; priority: string;
  daily: number; week: Week; budget: string; goal: string; d7: string; self: Record<string, number>;
}

const PERSONAS: Persona[] = [
  { email: "iniciante.direto@demo.protocol", name: "Rafael Monteiro", track: "direct", experience: "zero", difficulties: ["mineracao", "validacao", "consistencia"], priority: "mineracao", daily: 180, week: nights(19, 22), budget: "500", goal: "first_sale", d7: "Minerar e registrar 20 ofertas com sinais de escala.", self: { mineracao: 2, modelagem: 1, copywriting: 2 } },
  { email: "iniciante.organico@demo.protocol", name: "Camila Duarte", track: "organic", experience: "studied_no_sale", difficulties: ["trafego_organico", "consistencia"], priority: "trafego_organico", daily: 120, week: nights(8, 10, [1, 2, 3, 4, 5, 6]), budget: "none", goal: "side_income", d7: "Definir posicionamento e publicar 3 conteúdos.", self: { "trafego-organico": 3 } },
  { email: "validado@demo.protocol", name: "Bruno Tavares", track: "direct", experience: "validated_offer", difficulties: ["criativos", "metricas", "otimizacao"], priority: "criativos", daily: 240, week: nights(14, 18, [1, 2, 3, 4, 5]), budget: "10000", goal: "10k", d7: "Testar 6 novos criativos na oferta validada.", self: { criativos: 5, "trafego-pago": 6, "analise-metricas": 4 } },
  { email: "escala@demo.protocol", name: "Larissa Prado", track: "both", experience: "scaling", difficulties: ["escala", "equipe"], priority: "escala", daily: 360, week: nights(9, 17, [1, 2, 3, 4, 5]), budget: "30000+", goal: "scale", d7: "Mapear gargalos para escalar sem perder margem.", self: { escala: 6, "gestao-operacional": 5 } },
  { email: "pouco.tempo@demo.protocol", name: "Diego Ramos", track: "direct", experience: "studied_no_sale", difficulties: ["organizacao", "mineracao"], priority: "organizacao", daily: 60, week: nights(21, 22, [1, 3, 5, 6]), budget: "2000", goal: "first_offer", d7: "Manter 4 blocos curtos de execução na semana.", self: { "gestao-operacional": 3 } },
];

export async function seedDemoIfEmpty(driver: Driver) {
  const [{ n }] = (await driver.q<{ n: number }>(`select count(*)::int as n from profiles`)) as [{ n: number }];
  if (n > 0) return;
  const hash = await hashPassword(DEMO_PASSWORD);
  await driver.tx(async (tx) => {
    const mk = async (email: string, name: string, roles: string[], onboarded = false) => {
      const [p] = await tx.q<{ id: string }>(
        `insert into profiles (email, full_name, password_hash, status, is_demo, onboarding_completed_at)
         values ($1, $2, $3, 'active', true, $4) returning id`,
        [email, name, hash, onboarded ? new Date() : null],
      );
      for (const r of roles) await tx.q(`insert into user_roles (user_id, role) values ($1, $2)`, [p!.id, r]);
      return p!.id;
    };
    const admin = await mk("admin@demo.protocol", "Equipe Aristocrata", ["superadmin", "mentor"]);
    const mentora = await mk("mentora@demo.protocol", "Helena Vasconcelos", ["mentor"]);
    await catalog(tx, admin);

    for (const [i, p] of PERSONAS.entries()) {
      const id = await mk(p.email, p.name, ["student"], true);
      await tx.q(`insert into mentor_assignments (mentor_id, student_id) values ($1, $2)`, [i % 2 ? mentora : admin, id]);
      const weekly = p.week.reduce((a, w) => a + (w.enabled ? Math.min(w.end - w.start, p.daily) : 0), 0);
      await tx.q(
        `insert into student_diagnostics (student_id, version, track, experience_level, difficulties, priority_difficulty, daily_minutes,
           weekly_minutes, productive_period, budget_available, budget_monthly, main_goal, goals, context)
         values ($1, 1, $2, $3, $4, $5, $6, $7, 'night', $8, $8, $9, $10, '{"otherJob":"yes","team":"solo"}')`,
        [id, p.track, p.experience, p.difficulties, p.priority, p.daily, weekly, p.budget, p.goal, JSON.stringify({ d7: p.d7, d30: "", d60: "", d90: "" })],
      );
      for (const [wd, w] of p.week.entries()) if (w.enabled) await tx.q(`insert into student_availability (student_id, weekday, start_minute, end_minute) values ($1, $2, $3, $4)`, [id, wd, w.start, w.end]);
      for (const slug of p.track === "both" ? ["direct", "organic"] : [p.track]) {
        await tx.q(
          `insert into student_tracks (student_id, track_id, current_phase_id)
           select $1, t.id, (select id from learning_phases where track_id = t.id order by sort limit 1) from learning_tracks t where t.slug = $2`,
          [id, slug],
        );
      }
      for (const [slug, score] of Object.entries(p.self)) {
        await tx.q(`insert into skill_assessments (student_id, skill_id, source, score, assessed_by) select $1, id, 'self_initial', $3, $1 from skills where slug = $2`, [id, slug, score]);
      }
      await tx.q(`insert into onboarding_responses (student_id, current_step, answers, completed_at) values ($1, 14, '{}', now())`, [id]);
      await regenerateProtocol(tx, id, admin, "America/Sao_Paulo", "Seed de demonstração");
    }
    await mk("novo@demo.protocol", "Marina Alves", ["student"], false);
    const students = await tx.q<{ id: string; email: string; name: string }>(
      `select p.id, p.email, p.full_name as name from profiles p join user_roles r on r.user_id = p.id and r.role = 'student' order by p.created_at`);
    await seedScheduler(tx, {
      mentors: [{ id: mentora, email: "mentora@demo.protocol", name: "Helena Vasconcelos" }, { id: admin, email: "admin@demo.protocol", name: "Equipe Aristocrata" }],
      students,
    });
    await tx.q(`insert into mentor_assignments (mentor_id, student_id) select $1, id from profiles where email = 'novo@demo.protocol'`, [admin]);
  });
}
