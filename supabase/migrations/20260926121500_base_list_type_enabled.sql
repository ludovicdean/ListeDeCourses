-- Permet à chaque foyer d'afficher ou masquer les types de listes (mensuelle, pharmacie, etc.).

ALTER TABLE base_list_types
  ADD COLUMN IF NOT EXISTS is_enabled boolean NOT NULL DEFAULT true;
