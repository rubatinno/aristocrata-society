import type { Tx } from "@/lib/db/client";

/**
 * Agendamento do demo, na réplica local do Supabase (tabelas public.* do scheduler).
 * Mesmos ids do Society: a identidade é única (auth.users.id = society.profiles.id).
 */
export async function seedScheduler(tx: Tx, people: { mentors: { id: string; email: string; name: string }[]; students: { id: string; email: string; name: string }[] }) {
  // Sem o trigger handle_new_user: os vínculos são criados explicitamente abaixo.
  await tx.q(`set local session_replication_role = replica`);
  for (const p of [...people.mentors, ...people.students]) {
    await tx.q(`insert into auth.users (id, email, encrypted_password, email_confirmed_at, raw_user_meta_data)
                values ($1, $2, crypt('demo-protocol-2026', gen_salt('bf')), now(), jsonb_build_object('full_name', $3::text))
                on conflict (id) do nothing`, [p.id, p.email, p.name]);
  }
  const [helena, equipe] = people.mentors;
  await tx.q(`insert into public.profiles (id, full_name, headline, slug, timezone, session_duration_minutes, buffer_minutes, recurring_enabled, booking_window_days, min_notice_hours, is_admin)
              values ($1, $2, 'Tráfego direto e escala', 'helena', 'America/Sao_Paulo', 60, 10, true, 30, 2, false),
                     ($3, $4, 'Oferta, criativos e operação', 'equipe', 'America/Sao_Paulo', 60, 10, true, 30, 2, true)
              on conflict (id) do nothing`, [helena!.id, helena!.name, equipe!.id, equipe!.name]);
  // Helena: seg–sex 9h–12h e 14h–17h. Equipe: ter e qui 19h–21h + um sábado só para a 1ª chamada.
  for (const wd of [1, 2, 3, 4, 5]) {
    await tx.q(`insert into public.availability_rules (mentor_id, weekday, start_time, end_time, is_active) values ($1, $2, '09:00', '12:00', true), ($1, $2, '14:00', '17:00', true)`, [helena!.id, wd]);
  }
  for (const wd of [2, 4]) await tx.q(`insert into public.availability_rules (mentor_id, weekday, start_time, end_time, is_active) values ($1, $2, '19:00', '21:00', true)`, [equipe!.id, wd]);
  await tx.q(`insert into public.availability_dates (mentor_id, date, start_time, end_time, is_active, required_call_number)
              values ($1, current_date + (6 - extract(dow from current_date)::int + 7) % 7 + 1, '10:00', '12:00', true, 1)`, [equipe!.id]);

  const [plan] = await tx.q<{ id: string }>(`insert into public.plans (name, calls_per_week, total_calls, duration_days) values ('Mentoria Society · 6 meses', 1, 24, 180) returning id`);
  for (const s of people.students) {
    await tx.q(`insert into public.mentee_profiles (id, email, full_name, phone) values ($1, $2, $3, '+55 11 90000-0000') on conflict (id) do nothing`, [s.id, s.email, s.name]);
    await tx.q(`insert into public.approved_mentees (email, full_name, phone, plan_id, status, role, user_id, starts_at, group_link)
                values ($1, $2, '+55 11 90000-0000', $3, 'approved', 'mentee', $4, current_date - 20, 'https://chat.whatsapp.com/demo-society')
                on conflict (email) do nothing`, [s.email, s.name, plan!.id, s.id]);
    const [am] = await tx.q<{ id: string }>(`select id from public.approved_mentees where email = $1`, [s.email]);
    await tx.q(`insert into public.mentee_links (mentee_id, title, url) values ($1, 'Planilha de ofertas', 'https://docs.google.com/spreadsheets/demo')`, [am!.id]);
  }
  // Histórico: uma chamada realizada (o próximo agendamento vira a 2ª chamada).
  const first = people.students[0];
  if (first) {
    await tx.q(`insert into public.bookings (mentor_id, mentee_id, mentee_name, mentee_email, mentee_phone, notes, starts_at, ends_at, status)
                values ($1, $2, $3, $4, '+55 11 90000-0000', 'Diagnóstico inicial', date_trunc('hour', now()) - interval '9 days', date_trunc('hour', now()) - interval '9 days' + interval '1 hour', 'concluida')`,
      [helena!.id, first.id, first.name, first.email]);
  }
}
