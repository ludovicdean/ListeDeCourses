import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';

import { MEALS_CATEGORY_NAME, MEALS_CATEGORY_ORDER } from '@core/constants/special-categories';
import { BaseEmptyError, ListTypeNotFoundError, NoSelectionError } from '@core/errors/shopping-list.errors';
import { MemorySupabase, type MemoryRow } from '@core/testing/memory-supabase';

import { HouseholdService } from './household.service';
import { ShoppingListItemService } from './shopping-list-item.service';
import { ShoppingListSessionService } from './shopping-list-session.service';
import { SupabaseService } from './supabase.service';

const HOUSEHOLD_ID = 7;
const USER_ID = 'user-1';
const NOW = new Date(2026, 7, 28, 10, 0, 0).getTime();
const LIDL_NAME = 'courses lidl 28/08/26';
const SUPER_U_NAME = 'courses super u 28/08/26';

describe('ShoppingListSessionService session cycle', () => {
  let db: MemorySupabase;
  let invalidate: ReturnType<typeof vi.fn>;
  let service: ShoppingListSessionService;

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    db = new MemorySupabase();
    invalidate = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        {
          provide: SupabaseService,
          useValue: { supabase: db, userId: USER_ID } as unknown as SupabaseService,
        },
        {
          provide: HouseholdService,
          useValue: { householdId: HOUSEHOLD_ID } as unknown as HouseholdService,
        },
        {
          provide: ShoppingListItemService,
          useValue: { invalidate } as unknown as ShoppingListItemService,
        },
      ],
    });

    service = TestBed.inject(ShoppingListSessionService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('rejects an unknown list type', async () => {
    await expect(service.createFromBase(99)).rejects.toBeInstanceOf(ListTypeNotFoundError);
    expect(db.rows('shopping_lists')).toHaveLength(0);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('rejects an empty base list', async () => {
    const listTypeId = seedListType(db, { has_meal_categories: false });
    seedCategory(db, listTypeId, { name: 'Frigo', type: 'standard' });

    await expect(service.createFromBase(listTypeId)).rejects.toBeInstanceOf(BaseEmptyError);
    expect(db.rows('shopping_lists')).toHaveLength(0);
  });

  it('treats products stored on the meals category as an empty base', async () => {
    const listTypeId = seedListType(db, { has_meal_categories: true });
    const mealsCategoryId = seedCategory(db, listTypeId, { name: 'Repas', type: 'meals' });
    seedProduct(db, mealsCategoryId, { name: 'Ne compte pas' });

    await expect(service.createFromBase(listTypeId)).rejects.toBeInstanceOf(BaseEmptyError);
  });

  it('copies products, ingredients and meals into a preparing Lidl session', async () => {
    const listTypeId = seedListType(db, { has_meal_categories: true });
    const fridgeId = seedCategory(db, listTypeId, { name: 'Frigo', type: 'standard', order_index: 1 });
    const ingredientsId = seedCategory(db, listTypeId, {
      name: 'Ingrédients Repas',
      type: 'ingredients',
      order_index: 2,
    });
    const mealsCategoryId = seedCategory(db, listTypeId, {
      name: 'Repas',
      type: 'meals',
      order_index: 8,
    });
    seedProduct(db, fridgeId, { name: 'Lait', quantity: 4, order_index: 3 });
    seedProduct(db, ingredientsId, { name: 'Farine', quantity: 0.5, order_index: 1 });
    seedProduct(db, mealsCategoryId, { name: 'Produit ignoré' });
    seedMeal(db, listTypeId, { name: 'Pâtes', recipe_url: 'https://recette.test/pates', order_index: 4 });

    const otherHouseholdCategory = seedCategory(db, listTypeId, {
      name: 'Autre foyer',
      type: 'standard',
      household_id: 99,
    });
    seedProduct(db, otherHouseholdCategory, { name: 'Secret', household_id: 99 });

    const listId = await service.createFromBase(listTypeId);

    const list = db.rows('shopping_lists')[0];
    expect(list).toMatchObject({
      id: listId,
      user_id: USER_ID,
      household_id: HOUSEHOLD_ID,
      list_type_id: listTypeId,
      name: LIDL_NAME,
      created_at: NOW,
      status: 'preparing',
    });

    const items = itemsOf(db, listId);
    expect(items.map((item) => item['product_name'])).toEqual(['Lait', 'Farine', 'Pâtes']);
    expect(items[0]).toMatchObject({
      category_name: 'Frigo',
      category_order: 1,
      product_order: 3,
      quantity: 1,
      checked: false,
      picked_up: false,
      meal_done: false,
      item_type: 'product',
    });
    expect(items[1]).toMatchObject({
      category_name: 'Ingrédients Repas',
      quantity: 0.5,
      item_type: 'ingredient',
    });
    expect(items[2]).toMatchObject({
      category_name: MEALS_CATEGORY_NAME,
      category_order: 8,
      product_order: 4,
      quantity: 1,
      item_type: 'meal',
      recipe_url: 'https://recette.test/pates',
    });
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('falls back to the meals category order when that category is missing', async () => {
    const listTypeId = seedListType(db, { has_meal_categories: true });
    seedMeal(db, listTypeId, { name: 'Soupe' });

    const listId = await service.createFromBase(listTypeId);
    const [meal] = itemsOf(db, listId);

    expect(meal).toMatchObject({
      product_name: 'Soupe',
      category_order: MEALS_CATEGORY_ORDER,
      recipe_url: null,
    });
  });

  it('does not copy meals when the list type has no meal categories', async () => {
    const listTypeId = seedListType(db, { has_meal_categories: false });
    const fridgeId = seedCategory(db, listTypeId, { name: 'Frigo', type: 'standard' });
    seedProduct(db, fridgeId, { name: 'Lait' });
    seedMeal(db, listTypeId, { name: 'Pâtes' });

    const listId = await service.createFromBase(listTypeId);

    expect(itemsOf(db, listId).map((item) => item['product_name'])).toEqual(['Lait']);
  });

  it('suffixes the session name when one already exists that day', async () => {
    const listTypeId = seedListType(db);
    const fridgeId = seedCategory(db, listTypeId, { name: 'Frigo', type: 'standard' });
    seedProduct(db, fridgeId, { name: 'Lait' });
    db.insertRow('shopping_lists', {
      household_id: HOUSEHOLD_ID,
      list_type_id: listTypeId,
      name: LIDL_NAME,
      created_at: NOW,
      status: 'preparing',
    });

    const listId = await service.createFromBase(listTypeId);
    const created = db.rows('shopping_lists').find((row) => row['id'] === listId);

    expect(created?.['name']).toBe(`${LIDL_NAME} 2`);
  });

  it('rejects validation when nothing is checked and leaves the session preparing', async () => {
    const listId = seedShoppingList(db, { status: 'preparing' });
    seedListItem(db, listId, { product_name: 'Lait', checked: false });

    await expect(service.validateList(listId)).rejects.toBeInstanceOf(NoSelectionError);
    expect(listById(db, listId)?.['status']).toBe('preparing');
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('moves the session to shopping when at least one item is checked', async () => {
    const listId = seedShoppingList(db, { status: 'preparing' });
    seedListItem(db, listId, { product_name: 'Lait', checked: true });

    await service.validateList(listId);

    expect(listById(db, listId)?.['status']).toBe('shopping');
    expect(await firstValueFrom(service.getById(listId))).toMatchObject({
      id: listId,
      name: LIDL_NAME,
      status: 'shopping',
    });
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('returns a session to preparation and clears picked-up flags except meals', async () => {
    const listId = seedShoppingList(db, { status: 'shopping' });
    const otherListId = seedShoppingList(db, { name: 'autre', status: 'shopping' });
    seedListItem(db, listId, { product_name: 'Lait', item_type: 'product', picked_up: true });
    seedListItem(db, listId, { product_name: 'Farine', item_type: 'ingredient', picked_up: true });
    seedListItem(db, listId, { product_name: 'Pâtes', item_type: 'meal', picked_up: true });
    seedListItem(db, otherListId, { product_name: 'Pain', picked_up: true });

    await service.reopenForEditing(listId);

    expect(listById(db, listId)?.['status']).toBe('preparing');
    expect(itemNamed(db, listId, 'Lait')?.['picked_up']).toBe(false);
    expect(itemNamed(db, listId, 'Farine')?.['picked_up']).toBe(false);
    expect(itemNamed(db, listId, 'Pâtes')?.['picked_up']).toBe(true);
    expect(itemNamed(db, otherListId, 'Pain')?.['picked_up']).toBe(true);
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('refuses to defer an item unless the session is in the store', async () => {
    const listId = seedShoppingList(db, { status: 'preparing' });
    const itemId = seedListItem(db, listId, { product_name: 'Lait' });

    await expect(service.deferItemToFollowUpList(listId, itemId)).rejects.toThrow(
      'Seules les listes en magasin permettent de reporter un article.',
    );
    expect(db.rows('shopping_lists')).toHaveLength(1);
  });

  it('refuses to defer a missing item, an item from another list, or a meal', async () => {
    const listId = seedShoppingList(db, { status: 'shopping' });
    const otherListId = seedShoppingList(db, { name: 'autre', status: 'shopping' });
    const foreignItemId = seedListItem(db, otherListId, { product_name: 'Pain' });
    const mealId = seedListItem(db, listId, { product_name: 'Pâtes', item_type: 'meal' });

    await expect(service.deferItemToFollowUpList(listId, 404)).rejects.toThrow(
      'Article introuvable sur cette liste.',
    );
    await expect(service.deferItemToFollowUpList(listId, foreignItemId)).rejects.toThrow(
      'Article introuvable sur cette liste.',
    );
    await expect(service.deferItemToFollowUpList(listId, mealId)).rejects.toThrow(
      'Les repas ne peuvent pas être reportés de cette façon.',
    );
    expect(db.rows('shopping_lists')).toHaveLength(2);
  });

  it('moves a deferred item onto a new Super U follow-up and removes it from the source', async () => {
    const listTypeId = seedListType(db);
    const listId = seedShoppingList(db, { list_type_id: listTypeId, status: 'shopping' });
    const itemId = seedListItem(db, listId, {
      product_name: 'Lait',
      quantity: 2,
      checked: false,
      category_name: 'Frigo',
      category_order: 1,
      product_order: 3,
    });

    await service.deferItemToFollowUpList(listId, itemId);

    expect(itemsOf(db, listId)).toHaveLength(0);
    const followUp = db.rows('shopping_lists').find((row) => row['continued_from_list_id'] === listId);
    expect(followUp).toMatchObject({
      name: SUPER_U_NAME,
      status: 'preparing',
      list_type_id: listTypeId,
      user_id: USER_ID,
      household_id: HOUSEHOLD_ID,
    });
    expect(itemsOf(db, Number(followUp?.['id']))).toEqual([
      expect.objectContaining({
        product_name: 'Lait',
        quantity: 2,
        checked: true,
        picked_up: false,
        category_name: 'Frigo',
        category_order: 1,
        product_order: 3,
      }),
    ]);
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('reuses the open follow-up and ignores a completed one', async () => {
    const listId = seedShoppingList(db, { status: 'shopping' });
    db.insertRow('shopping_lists', {
      household_id: HOUSEHOLD_ID,
      list_type_id: 1,
      name: 'ancienne suite',
      created_at: NOW - 1_000,
      status: 'completed',
      continued_from_list_id: listId,
    });
    const openFollowUpId = Number(
      db.insertRow('shopping_lists', {
        household_id: HOUSEHOLD_ID,
        list_type_id: 1,
        name: 'suite ouverte',
        created_at: NOW,
        status: 'preparing',
        continued_from_list_id: listId,
      })['id'],
    );
    const firstId = seedListItem(db, listId, { product_name: 'Lait' });
    const secondId = seedListItem(db, listId, { product_name: 'Pain' });

    await service.deferItemToFollowUpList(listId, firstId);
    await service.deferItemToFollowUpList(listId, secondId);

    const followUps = db
      .rows('shopping_lists')
      .filter((row) => row['continued_from_list_id'] === listId && row['status'] !== 'completed');
    expect(followUps.map((row) => row['id'])).toEqual([openFollowUpId]);
    expect(itemsOf(db, openFollowUpId).map((item) => item['product_name'])).toEqual(['Lait', 'Pain']);
  });

  it('completes a store session by copying leftovers and resetting meals', async () => {
    const listId = seedShoppingList(db, { status: 'shopping' });
    seedListItem(db, listId, { product_name: 'Déjà pris', item_type: 'product', checked: true, picked_up: true });
    seedListItem(db, listId, {
      product_name: 'Oublié coché',
      item_type: 'product',
      checked: true,
      picked_up: false,
    });
    seedListItem(db, listId, {
      product_name: 'Produit non coché',
      item_type: 'product',
      checked: false,
      picked_up: false,
    });
    seedListItem(db, listId, {
      product_name: 'Farine',
      item_type: 'ingredient',
      checked: false,
      picked_up: false,
      quantity: 0.5,
    });
    seedListItem(db, listId, {
      product_name: 'Pâtes',
      item_type: 'meal',
      meal_done: true,
      recipe_url: 'https://recette.test/pates',
    });

    await service.updateStatus(listId, 'completed');

    expect(listById(db, listId)?.['status']).toBe('completed');
    expect(itemsOf(db, listId).map((item) => item['product_name'])).toEqual([
      'Déjà pris',
      'Oublié coché',
      'Produit non coché',
      'Farine',
      'Pâtes',
    ]);

    const followUp = db.rows('shopping_lists').find((row) => row['continued_from_list_id'] === listId);
    expect(followUp).toMatchObject({ name: SUPER_U_NAME, status: 'preparing' });
    expect(itemsOf(db, Number(followUp?.['id']))).toEqual([
      expect.objectContaining({
        product_name: 'Oublié coché',
        item_type: 'product',
        checked: true,
        picked_up: false,
      }),
      expect.objectContaining({
        product_name: 'Farine',
        item_type: 'ingredient',
        quantity: 0.5,
        checked: true,
        picked_up: false,
      }),
      expect.objectContaining({
        product_name: 'Pâtes',
        item_type: 'meal',
        meal_done: false,
        checked: true,
        recipe_url: 'https://recette.test/pates',
      }),
    ]);
  });

  it('does not copy a meal whose name is already on the follow-up', async () => {
    const listId = seedShoppingList(db, { status: 'shopping' });
    const followUpId = Number(
      db.insertRow('shopping_lists', {
        household_id: HOUSEHOLD_ID,
        list_type_id: 1,
        name: 'suite ouverte',
        created_at: NOW,
        status: 'preparing',
        continued_from_list_id: listId,
      })['id'],
    );
    seedListItem(db, followUpId, { product_name: ' pâtes ', item_type: 'meal' });
    seedListItem(db, listId, { product_name: 'Pâtes', item_type: 'meal', meal_done: true });
    seedListItem(db, listId, { product_name: 'Soupe', item_type: 'meal' });
    seedListItem(db, listId, { product_name: 'Lait', item_type: 'product', checked: true, picked_up: false });

    await service.updateStatus(listId, 'completed');

    expect(itemsOf(db, followUpId).map((item) => item['product_name'])).toEqual([
      ' pâtes ',
      'Lait',
      'Soupe',
    ]);
  });

  it('does not open a follow-up when every non-meal item was picked up', async () => {
    const listId = seedShoppingList(db, { status: 'shopping' });
    seedListItem(db, listId, { product_name: 'Lait', checked: true, picked_up: true });
    seedListItem(db, listId, { product_name: 'Pâtes', item_type: 'meal', meal_done: true });

    await service.updateStatus(listId, 'completed');

    expect(listById(db, listId)?.['status']).toBe('completed');
    expect(db.rows('shopping_lists')).toHaveLength(1);
    expect(itemNamed(db, listId, 'Pâtes')?.['meal_done']).toBe(true);
  });

  it('does not carry items when a preparing session is completed', async () => {
    const listId = seedShoppingList(db, { status: 'preparing' });
    seedListItem(db, listId, { product_name: 'Lait', checked: false, picked_up: false });

    await service.updateStatus(listId, 'completed');

    expect(listById(db, listId)?.['status']).toBe('completed');
    expect(db.rows('shopping_lists')).toHaveLength(1);
    expect(itemsOf(db, listId)).toHaveLength(1);
  });

  it('leaves an unknown session untouched when completing', async () => {
    await expect(service.updateStatus(404, 'completed')).resolves.toBeUndefined();
    expect(db.rows('shopping_lists')).toHaveLength(0);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('marks a session shopping without requiring a selection', async () => {
    const listId = seedShoppingList(db, { status: 'preparing' });

    await service.updateStatus(listId, 'shopping');

    expect(listById(db, listId)?.['status']).toBe('shopping');
    expect(invalidate).toHaveBeenCalledOnce();
  });

  it('deletes the session and its items', async () => {
    const listId = seedShoppingList(db);
    const keptId = seedShoppingList(db, { name: 'conservée' });
    seedListItem(db, listId, { product_name: 'Lait' });
    seedListItem(db, keptId, { product_name: 'Pain' });

    await service.delete(listId);

    expect(listById(db, listId)).toBeUndefined();
    expect(itemsOf(db, listId)).toHaveLength(0);
    expect(itemNamed(db, keptId, 'Pain')).toBeDefined();
    expect(await service.getSessionById(listId)).toBeUndefined();
    expect(invalidate).toHaveBeenCalledOnce();
  });
});

function seedListType(db: MemorySupabase, overrides: MemoryRow = {}): number {
  return Number(
    db.insertRow('base_list_types', {
      household_id: HOUSEHOLD_ID,
      name: 'Courses hebdomadaire',
      order_index: 0,
      has_meal_categories: true,
      is_enabled: true,
      ...overrides,
    })['id'],
  );
}

function seedCategory(
  db: MemorySupabase,
  listTypeId: number,
  overrides: MemoryRow = {},
): number {
  return Number(
    db.insertRow('base_categories', {
      household_id: HOUSEHOLD_ID,
      list_type_id: listTypeId,
      name: 'Frigo',
      order_index: 0,
      type: 'standard',
      ...overrides,
    })['id'],
  );
}

function seedProduct(db: MemorySupabase, categoryId: number, overrides: MemoryRow = {}): number {
  return Number(
    db.insertRow('base_products', {
      household_id: HOUSEHOLD_ID,
      category_id: categoryId,
      name: 'Produit',
      quantity: null,
      order_index: 0,
      ...overrides,
    })['id'],
  );
}

function seedMeal(db: MemorySupabase, listTypeId: number, overrides: MemoryRow = {}): number {
  return Number(
    db.insertRow('base_meals', {
      household_id: HOUSEHOLD_ID,
      list_type_id: listTypeId,
      name: 'Repas',
      recipe_url: null,
      order_index: 0,
      ...overrides,
    })['id'],
  );
}

function seedShoppingList(db: MemorySupabase, overrides: MemoryRow = {}): number {
  return Number(
    db.insertRow('shopping_lists', {
      household_id: HOUSEHOLD_ID,
      list_type_id: 1,
      name: LIDL_NAME,
      created_at: NOW,
      status: 'preparing',
      user_id: USER_ID,
      ...overrides,
    })['id'],
  );
}

function seedListItem(db: MemorySupabase, listId: number, overrides: MemoryRow = {}): number {
  return Number(
    db.insertRow('shopping_list_items', {
      household_id: HOUSEHOLD_ID,
      user_id: USER_ID,
      shopping_list_id: listId,
      category_name: 'Frigo',
      category_order: 0,
      product_name: 'Article',
      product_order: 0,
      quantity: 1,
      checked: false,
      picked_up: false,
      meal_done: false,
      item_type: 'product',
      recipe_url: null,
      ...overrides,
    })['id'],
  );
}

function listById(db: MemorySupabase, listId: number): MemoryRow | undefined {
  return db.rows('shopping_lists').find((row) => row['id'] === listId);
}

function itemsOf(db: MemorySupabase, listId: number): MemoryRow[] {
  return db.rows('shopping_list_items').filter((row) => row['shopping_list_id'] === listId);
}

function itemNamed(db: MemorySupabase, listId: number, name: string): MemoryRow | undefined {
  return itemsOf(db, listId).find((row) => row['product_name'] === name);
}
