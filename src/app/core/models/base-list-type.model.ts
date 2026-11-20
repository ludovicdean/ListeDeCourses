export interface BaseListType {
  id?: number;
  name: string;
  order: number;
  /** Affiche les catégories spéciales Ingrédients Repas et Repas. */
  hasMealCategories: boolean;
  /** Type visible sur l'accueil et accessible dans l'app. */
  enabled: boolean;
}

export type BaseListTypeInput = Omit<BaseListType, 'id'>;
