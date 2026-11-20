-- Liste de suivi générée pendant ou à la fin d'une session « en magasin »
ALTER TABLE shopping_lists
  ADD COLUMN IF NOT EXISTS continued_from_list_id bigint REFERENCES shopping_lists (id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_shopping_lists_continued_from
  ON shopping_lists (continued_from_list_id)
  WHERE continued_from_list_id IS NOT NULL;
