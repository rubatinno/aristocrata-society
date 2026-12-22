-- ============================================================================
-- 0009 — Drive de criativos por oferta (link de pasta do Google Drive ou similar).
-- ============================================================================
alter table student_offers add column creatives_url text check (length(creatives_url) <= 600);
