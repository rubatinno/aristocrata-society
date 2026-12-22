// Carrega o catálogo da Aristocrata University (cópia em data/university-campus-snapshot.json) no banco de teste,
// fazendo o mesmo que o botão "Sincronizar University" do painel. Rodar com --conditions=react-server.
import { sys } from "../src/lib/db/client";
import { snapshotPayload, campusToRows } from "../src/lib/university/aristocrata";
import { importCatalog } from "../src/lib/university/import";
const OWNER = "luizflaviorubatino10@gmail.com";
const r = await sys(async (tx) => {
  const [admin] = await tx.q<{ id: string }>(`select id from profiles where email = $1`, [OWNER]);
  const { rows, skipped } = campusToRows(snapshotPayload());
  const res = await importCatalog(tx, rows, "api", admin!.id, skipped);
  await tx.q(`insert into phase_lessons (phase_id, lesson_id, requirement)
              select p.id, l.id, 'mandatory' from learning_phases p cross join university_lessons l
               where p.sort = 1 and l.status = 'published' and 'campus:iniciacao' = any(l.tags) on conflict do nothing`);
  const [n] = await tx.q<{ n: number }>(`select count(*)::int n from university_lessons where status = 'published'`);
  return { ...res, publicadas: n!.n };
});
console.log(r);
process.exit(0);
