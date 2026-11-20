-- Repas réalisé (distinct de picked_up en magasin et checked en préparation).

ALTER TABLE shopping_list_items
  ADD COLUMN IF NOT EXISTS meal_done boolean NOT NULL DEFAULT false;

UPDATE shopping_list_items
SET meal_done = true
WHERE item_type = 'meal' AND picked_up = true;
