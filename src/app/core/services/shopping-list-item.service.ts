import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, catchError, from, map, type Observable, of, switchMap } from 'rxjs';

import {
  INGREDIENTS_CATEGORY_NAME,
  INGREDIENTS_CATEGORY_ORDER,
  MEALS_CATEGORY_NAME,
  MEALS_CATEGORY_ORDER,
  PICKED_IN_STORE_CATEGORY_NAME,
  PICKED_IN_STORE_CATEGORY_ORDER,
} from '@core/constants/special-categories';
import {
  mapSupabaseBaseMeal,
  mapSupabaseShoppingList,
  mapSupabaseShoppingListItem,
} from '@core/database/supabase-mapper';
import { MealDeleteNotDoneError, throwShoppingListFailure } from '@core/errors/shopping-list.errors';
import { HUB_RECENT_SESSIONS_MEAL_LIMIT } from '@core/models/shopping-list-hub.model';
import {
  type ShoppingList,
  type ShoppingListCategoryGroup,
  type ShoppingListItem,
  type ShoppingListStatus,
} from '@core/models/shopping-list.model';
import { extractSessionName } from '@core/utils/session-name.utils';
import { HouseholdService } from './household.service';
import { SupabaseService } from './supabase.service';

export interface GroupedItemsLoad {
  groups: ShoppingListCategoryGroup[];
  error: unknown;
}

export interface MealsLoad {
  meals: ShoppingListItem[];
  error: unknown;
}

const LOAD_GROUPS_FAILED = 'Impossible de charger les articles de la liste.';
const LOAD_MEALS_FAILED = 'Impossible de charger les repas.';

const SHOPPING_LIST_ITEM_SELECT =
  'id, shopping_list_id, category_name, category_order, product_name, product_order, quantity, checked, picked_up, meal_done, item_type, recipe_url';

@Injectable({ providedIn: 'root' })
export class ShoppingListItemService {
  private readonly supabase = inject(SupabaseService);
  private readonly householdService = inject(HouseholdService);
  private readonly refresh$ = new BehaviorSubject<void>(undefined);

  getGroupedItems(
    listId: number,
    statusOverride?: ShoppingListStatus,
  ): Observable<GroupedItemsLoad> {
    return this.refresh$.pipe(
      switchMap(() =>
        from(this.fetchGroupedItemsForList(listId, statusOverride)).pipe(
          map((groups) => ({ groups, error: null })),
          catchError((error: unknown) => of({ groups: [], error: error ?? LOAD_GROUPS_FAILED })),
        ),
      ),
    );
  }

  private async fetchGroupedItemsForList(
    listId: number,
    statusOverride?: ShoppingListStatus,
  ): Promise<ShoppingListCategoryGroup[]> {
    const householdId = this.householdService.householdId;

    const { data: listRow, error: listError } = await this.supabase.supabase
      .from('shopping_lists')
      .select('list_type_id, status')
      .eq('household_id', householdId)
      .eq('id', listId)
      .maybeSingle();

    if (listError) {
      throwShoppingListFailure(listError, 'Impossible de charger la liste.');
    }

    let hasMealCategories = false;
    if (listRow) {
      const { data: listTypeRow, error: listTypeError } = await this.supabase.supabase
        .from('base_list_types')
        .select('has_meal_categories')
        .eq('household_id', householdId)
        .eq('id', listRow['list_type_id'])
        .maybeSingle();

      if (listTypeError) {
        throwShoppingListFailure(listTypeError, 'Impossible de charger le type de liste.');
      }

      hasMealCategories = Boolean(listTypeRow?.['has_meal_categories']);
    }

    const status = statusOverride ?? (listRow ? (String(listRow['status']) as ShoppingListStatus) : undefined);

    let query = this.supabase.supabase
      .from('shopping_list_items')
      .select(SHOPPING_LIST_ITEM_SELECT)
      .eq('household_id', householdId)
      .eq('shopping_list_id', listId);

    if (status === 'shopping' || status === 'completed') {
      query = query.or('checked.eq.true,item_type.eq.ingredient,item_type.eq.meal');
    }

    const { data: itemRows, error: itemsError } = await query
      .order('category_order')
      .order('product_order');

    if (itemsError) {
      throwShoppingListFailure(itemsError, 'Impossible de charger les articles.');
    }

    const items = (itemRows ?? []).map(mapSupabaseShoppingListItem);
    const groups = new Map<string, ShoppingListCategoryGroup>();

    for (const item of items) {
      if (item.itemType === 'meal' || item.categoryName === MEALS_CATEGORY_NAME) {
        continue;
      }

      let group = groups.get(item.categoryName);
      if (!group) {
        group = {
          categoryName: item.categoryName,
          categoryOrder: item.categoryOrder,
          items: [],
        };
        groups.set(item.categoryName, group);
      }
      group.items.push(item);
    }

    if (status === 'shopping') {
      return this.buildShoppingStoreGroups(groups);
    }

    return this.mergeSpecialCategoryGroups(groups, status as ShoppingListStatus, hasMealCategories);
  }

  getRecentHubMeals(
    listTypeId: number,
    sessionLimit = HUB_RECENT_SESSIONS_MEAL_LIMIT,
  ): Observable<ShoppingListItem[]> {
    return this.refresh$.pipe(
      switchMap(() =>
        from(this.fetchRecentHubMeals(listTypeId, sessionLimit)).pipe(catchError(() => of([]))),
      ),
    );
  }

  getMealsForList(listId: number): Observable<MealsLoad> {
    return this.refresh$.pipe(
      switchMap(() =>
        from(this.fetchMealsForList(listId)).pipe(
          map((meals) => ({ meals, error: null })),
          catchError((error: unknown) => of({ meals: [], error: error ?? LOAD_MEALS_FAILED })),
        ),
      ),
    );
  }

  private async fetchMealsForList(listId: number): Promise<ShoppingListItem[]> {
        const householdId = this.householdService.householdId;

        const { data: listRow, error: listError } = await this.supabase.supabase
          .from('shopping_lists')
          .select('list_type_id')
          .eq('household_id', householdId)
          .eq('id', listId)
          .maybeSingle();

        if (listError) {
          throwShoppingListFailure(listError, 'Impossible de charger la liste.');
        }

        if (!listRow) {
          return [];
        }

        const listTypeId = Number(listRow['list_type_id']);

        const { data: mealRows, error: mealsError } = await this.supabase.supabase
          .from('shopping_list_items')
          .select(
            SHOPPING_LIST_ITEM_SELECT,
          )
          .eq('household_id', householdId)
          .eq('shopping_list_id', listId)
          .eq('item_type', 'meal')
          .order('product_order');

        if (mealsError) {
          throwShoppingListFailure(mealsError, 'Impossible de charger les repas.');
        }

        const sessionMeals = (mealRows ?? []).map(mapSupabaseShoppingListItem);
        if (sessionMeals.length > 0) {
          return sessionMeals;
        }

        const { data: listTypeRow, error: listTypeError } = await this.supabase.supabase
          .from('base_list_types')
          .select('has_meal_categories')
          .eq('household_id', householdId)
          .eq('id', listTypeId)
          .maybeSingle();

        if (listTypeError) {
          throwShoppingListFailure(listTypeError, 'Impossible de charger le type de liste.');
        }

        if (!listTypeRow || !Boolean(listTypeRow['has_meal_categories'])) {
          return [];
        }

        const { data: baseMealRows, error: baseMealsError } = await this.supabase.supabase
          .from('base_meals')
          .select('id, list_type_id, name, recipe_url, order_index')
          .eq('household_id', householdId)
          .eq('list_type_id', listTypeId)
          .order('order_index');

        if (baseMealsError) {
          throwShoppingListFailure(baseMealsError, 'Impossible de charger les repas.');
        }

        const { data: mealsCategoryRow, error: mealsCategoryError } = await this.supabase.supabase
          .from('base_categories')
          .select('order_index')
          .eq('household_id', householdId)
          .eq('list_type_id', listTypeId)
          .eq('type', 'meals')
          .maybeSingle();

        if (mealsCategoryError) {
          throwShoppingListFailure(mealsCategoryError, 'Impossible de charger la catégorie repas.');
        }

        const categoryOrder = mealsCategoryRow
          ? Number(mealsCategoryRow['order_index'])
          : MEALS_CATEGORY_ORDER;

        return (baseMealRows ?? []).map(mapSupabaseBaseMeal).map((meal) => ({
          shoppingListId: listId,
          categoryName: MEALS_CATEGORY_NAME,
          categoryOrder,
          productName: meal.name,
          productOrder: meal.order,
          quantity: 1,
          checked: false,
          pickedUp: false,
          mealDone: false,
          itemType: 'meal' as const,
          recipeUrl: meal.recipeUrl,
        }));
  }

  async addIngredient(listId: number, name: string, quantity: number): Promise<number> {
    const productOrder = await this.getNextOrderInCategory(listId, INGREDIENTS_CATEGORY_NAME);

    const { data, error } = await this.supabase.supabase
      .from('shopping_list_items')
      .insert({
        user_id: this.supabase.userId,
        household_id: this.householdService.householdId,
        shopping_list_id: listId,
        category_name: INGREDIENTS_CATEGORY_NAME,
        category_order: INGREDIENTS_CATEGORY_ORDER,
        product_name: name,
        product_order: productOrder,
        quantity,
        checked: false,
        picked_up: false,
        meal_done: false,
        item_type: 'ingredient',
      })
      .select('id')
      .single();

    if (error || !data) {
      throwShoppingListFailure(error, "Impossible d'ajouter l'ingrédient");
    }

    this.refresh();
    return Number(data['id']);
  }

  async addMeal(listId: number, name: string, recipeUrl?: string): Promise<number> {
    const productOrder = await this.getNextOrderInCategory(listId, MEALS_CATEGORY_NAME);

    const { data, error } = await this.supabase.supabase
      .from('shopping_list_items')
      .insert({
        user_id: this.supabase.userId,
        household_id: this.householdService.householdId,
        shopping_list_id: listId,
        category_name: MEALS_CATEGORY_NAME,
        category_order: MEALS_CATEGORY_ORDER,
        product_name: name,
        product_order: productOrder,
        quantity: 1,
        checked: false,
        picked_up: false,
        meal_done: false,
        item_type: 'meal',
        recipe_url: recipeUrl ?? null,
      })
      .select('id')
      .single();

    if (error || !data) {
      throwShoppingListFailure(error, "Impossible d'ajouter le repas");
    }

    this.refresh();
    return Number(data['id']);
  }

  async updateIngredientItem(id: number, name: string, quantity: number): Promise<void> {
    const { error } = await this.supabase.supabase
      .from('shopping_list_items')
      .update({ product_name: name, quantity, checked: quantity > 0 })
      .eq('household_id', this.householdService.householdId)
      .eq('id', id);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    this.refresh();
  }

  async updateMealItem(id: number, name: string, recipeUrl?: string): Promise<void> {
    const { error } = await this.supabase.supabase
      .from('shopping_list_items')
      .update({ product_name: name, recipe_url: recipeUrl ?? null })
      .eq('household_id', this.householdService.householdId)
      .eq('id', id);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    this.refresh();
  }

  async deleteItem(id: number): Promise<void> {
    const { data: row, error: fetchError } = await this.supabase.supabase
      .from('shopping_list_items')
      .select('item_type, category_name, meal_done')
      .eq('household_id', this.householdService.householdId)
      .eq('id', id)
      .maybeSingle();

    if (fetchError) {
      throwShoppingListFailure(fetchError, "Impossible de charger l'article.");
    }

    if (!row) {
      return;
    }

    const isMeal =
      row['item_type'] === 'meal' || row['category_name'] === MEALS_CATEGORY_NAME;
    if (isMeal && !row['meal_done']) {
      throw new MealDeleteNotDoneError();
    }

    const { error } = await this.supabase.supabase
      .from('shopping_list_items')
      .delete()
      .eq('household_id', this.householdService.householdId)
      .eq('id', id);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    this.refresh();
  }

  async updateItem(
    id: number,
    changes: Partial<Pick<ShoppingListItem, 'quantity' | 'checked' | 'pickedUp' | 'mealDone'>>,
  ): Promise<void> {
    const payload: Record<string, unknown> = {};
    if (changes.quantity !== undefined) {
      payload['quantity'] = changes.quantity;
    }
    if (changes.checked !== undefined) {
      payload['checked'] = changes.checked;
    }
    if (changes.pickedUp !== undefined) {
      payload['picked_up'] = changes.pickedUp;
    }
    if (changes.mealDone !== undefined) {
      payload['meal_done'] = changes.mealDone;
    }

    if (Object.keys(payload).length === 0) {
      return;
    }

    const { error } = await this.supabase.supabase
      .from('shopping_list_items')
      .update(payload)
      .eq('household_id', this.householdService.householdId)
      .eq('id', id);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    this.refresh();
  }

  private buildShoppingStoreGroups(
    groups: Map<string, ShoppingListCategoryGroup>,
  ): ShoppingListCategoryGroup[] {
    const pickedItems: ShoppingListItem[] = [];
    const standard: ShoppingListCategoryGroup[] = [];
    let ingredientsUnpicked: ShoppingListItem[] = [];
    let ingredientsOrder = INGREDIENTS_CATEGORY_ORDER;

    for (const group of groups.values()) {
      if (group.categoryName === MEALS_CATEGORY_NAME) {
        continue;
      }

      const unpicked = group.items.filter((item) => !item.pickedUp);
      const picked = group.items.filter((item) => item.pickedUp);
      pickedItems.push(...picked);

      if (group.categoryName === INGREDIENTS_CATEGORY_NAME) {
        ingredientsOrder = group.categoryOrder;
        ingredientsUnpicked = unpicked;
      } else if (unpicked.length > 0) {
        standard.push({
          categoryName: group.categoryName,
          categoryOrder: group.categoryOrder,
          items: unpicked,
        });
      }
    }

    standard.sort((a, b) => a.categoryOrder - b.categoryOrder);

    const result = [...standard];

    if (ingredientsUnpicked.length > 0) {
      result.push({
        categoryName: INGREDIENTS_CATEGORY_NAME,
        categoryOrder: ingredientsOrder,
        items: ingredientsUnpicked,
      });
    }

    if (pickedItems.length > 0) {
      pickedItems.sort(
        (a, b) => a.categoryOrder - b.categoryOrder || a.productOrder - b.productOrder,
      );
      result.push({
        categoryName: PICKED_IN_STORE_CATEGORY_NAME,
        categoryOrder: PICKED_IN_STORE_CATEGORY_ORDER,
        items: pickedItems,
      });
    }

    return result;
  }

  private mergeSpecialCategoryGroups(
    groups: Map<string, ShoppingListCategoryGroup>,
    status: ShoppingListStatus | undefined,
    hasMealCategories: boolean,
  ): ShoppingListCategoryGroup[] {
    const standard: ShoppingListCategoryGroup[] = [];
    let ingredients: ShoppingListCategoryGroup | undefined;

    for (const group of groups.values()) {
      if (group.categoryName === INGREDIENTS_CATEGORY_NAME) {
        ingredients = group;
      } else if (group.categoryName !== MEALS_CATEGORY_NAME) {
        standard.push(group);
      }
    }

    standard.sort((a, b) => a.categoryOrder - b.categoryOrder);

    const result = [...standard];

    if (ingredients?.items.length) {
      result.push(ingredients);
    } else if (status === 'preparing' && hasMealCategories) {
      result.push({
        categoryName: INGREDIENTS_CATEGORY_NAME,
        categoryOrder: INGREDIENTS_CATEGORY_ORDER,
        items: [],
      });
    }

    return result;
  }

  private async getNextOrderInCategory(listId: number, categoryName: string): Promise<number> {
    const { data, error } = await this.supabase.supabase
      .from('shopping_list_items')
      .select('product_order')
      .eq('household_id', this.householdService.householdId)
      .eq('shopping_list_id', listId)
      .eq('category_name', categoryName)
      .order('product_order', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    return (data ? Number(data['product_order']) : -1) + 1;
  }

  invalidate(): void {
    this.refresh$.next();
  }

  private async fetchRecentHubMeals(
    listTypeId: number,
    sessionLimit: number,
  ): Promise<ShoppingListItem[]> {
    if (!Number.isFinite(listTypeId) || listTypeId <= 0) {
      return [];
    }

    const householdId = this.householdService.householdId;

    const { data: listRows, error: listsError } = await this.supabase.supabase
      .from('shopping_lists')
      .select('id, list_type_id, name, created_at, status')
      .eq('household_id', householdId)
      .eq('list_type_id', listTypeId)
      .order('created_at', { ascending: false })
      .limit(sessionLimit);

    if (listsError) {
      throwShoppingListFailure(listsError, 'Impossible de charger les listes.');
    }

    const sessions: ShoppingList[] = (listRows ?? []).map((row) => {
      const mapped = mapSupabaseShoppingList(row);
      return {
        ...mapped,
        name: extractSessionName(mapped),
        status: this.normalizeListStatus(mapped.status),
      };
    });

    const listIds = sessions
      .filter((session) => session.id !== undefined)
      .map((session) => session.id!);

    if (listIds.length === 0) {
      return [];
    }

    const { data: mealRows, error: mealsError } = await this.supabase.supabase
      .from('shopping_list_items')
      .select(
        SHOPPING_LIST_ITEM_SELECT,
      )
      .eq('household_id', householdId)
      .eq('item_type', 'meal')
      .in('shopping_list_id', listIds)
      .order('product_order');

    if (mealsError) {
      throwShoppingListFailure(mealsError, 'Impossible de charger les repas.');
    }

    const mealsByListId = new Map<number, ShoppingListItem[]>();
    for (const row of mealRows ?? []) {
      const meal = mapSupabaseShoppingListItem(row);
      const listId = meal.shoppingListId;
      const bucket = mealsByListId.get(listId);
      if (bucket) {
        bucket.push(meal);
      } else {
        mealsByListId.set(listId, [meal]);
      }
    }

    const meals = sessions
      .filter((session): session is ShoppingList & { id: number } => session.id !== undefined)
      .flatMap((session) => mealsByListId.get(session.id) ?? []);

    return this.distinctAndSortHubMeals(meals);
  }

  private distinctAndSortHubMeals(meals: ShoppingListItem[]): ShoppingListItem[] {
    const seen = new Set<string>();
    const distinct: ShoppingListItem[] = [];

    for (const meal of meals) {
      const key = `${meal.productName.trim().toLocaleLowerCase('fr')}\0${meal.mealDone}`;
      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      distinct.push(meal);
    }

    return distinct.sort((a, b) =>
      a.productName.localeCompare(b.productName, 'fr', { sensitivity: 'base' }),
    );
  }

  private normalizeListStatus(status: ShoppingListStatus | undefined): ShoppingListStatus {
    if (status === 'shopping' || status === 'completed' || status === 'preparing') {
      return status;
    }

    return 'preparing';
  }

  private refresh(): void {
    this.refresh$.next();
  }
}
