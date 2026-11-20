import type { BaseListSeedCategory } from './base-list.seed';

/** Catalogue de départ pour les nouveaux foyers (liste hebdomadaire vide uniquement). */
export const GENERIC_WEEKLY_LIST_SEED: BaseListSeedCategory[] = [
  {
    name: 'Fruits et légumes',
    products: [
      'Bananes',
      'Pommes',
      'Oranges',
      'Tomates',
      'Carottes',
      'Salade',
      'Oignons',
      'Pommes de terre',
    ],
  },
  {
    name: 'Frais',
    products: [
      'Lait',
      'Œufs',
      'Beurre',
      'Yaourts nature',
      'Fromage râpé',
      'Jambon blanc',
      'Crème fraîche',
    ],
  },
  {
    name: 'Boulangerie',
    products: ['Pain', 'Baguette', 'Pains au lait', 'Biscottes'],
  },
  {
    name: 'Épicerie',
    products: [
      'Pâtes',
      'Riz',
      'Huile d’olive',
      'Huile de tournesol',
      'Sucre',
      'Farine',
      'Café',
      'Thé',
      'Conserves de tomates',
      'Pois chiches',
    ],
  },
  {
    name: 'Condiments et sauces',
    products: ['Ketchup', 'Mayonnaise', 'Moutarde', 'Vinaigre', 'Sel', 'Poivre'],
  },
  {
    name: 'Boissons',
    products: ['Eau plate', 'Eau gazeuse', 'Jus de fruits'],
  },
  {
    name: 'Surgelés',
    products: ['Légumes surgelés', 'Frites surgelées', 'Glaces'],
  },
  {
    name: 'Entretien et hygiène',
    products: [
      'Papier toilette',
      'Essuie-tout',
      'Liquide vaisselle',
      'Lessive',
      'Sacs poubelle',
      'Dentifrice',
      'Savon',
    ],
  },
];
