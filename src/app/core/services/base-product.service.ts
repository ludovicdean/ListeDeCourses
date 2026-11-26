import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, type Observable, switchMap } from 'rxjs';

import {
  CategoryListTypeMismatchError,
  CategoryNotAssignableError,
  CategoryNotFoundError,
  ProductNotFoundError,
  throwShoppingListFailure,
} from '@core/errors/shopping-list.errors';
import { mapSupabaseBaseProduct } from '@core/database/supabase-mapper';
import type { BaseCategoryType } from '@core/models/base-category.model';
import type { BaseProduct, BaseProductInput } from '@core/models/base-product.model';
import { HouseholdService } from './household.service';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class BaseProductService {
  private readonly supabase = inject(SupabaseService);
  private readonly householdService = inject(HouseholdService);
  private readonly refresh$ = new BehaviorSubject<void>(undefined);

  getByCategory(categoryId: number): Observable<BaseProduct[]> {
    return this.refresh$.pipe(
      switchMap(async () => {
        const { data, error } = await this.supabase.supabase
          .from('base_products')
          .select('id, category_id, name, quantity, order_index')
          .eq('household_id', this.householdService.householdId)
          .eq('category_id', categoryId)
          .order('order_index');

        if (error) {
          throwShoppingListFailure(error, 'Impossible de charger les produits.');
        }

        return (data ?? []).map(mapSupabaseBaseProduct);
      }),
    );
  }

  async create(input: BaseProductInput): Promise<number> {
    const { data, error } = await this.supabase.supabase
      .from('base_products')
      .insert({
        user_id: this.supabase.userId,
        household_id: this.householdService.householdId,
        category_id: input.categoryId,
        name: input.name,
        quantity: input.quantity ?? null,
        order_index: input.order,
      })
      .select('id')
      .single();

    if (error || !data) {
      throwShoppingListFailure(error, 'Impossible de créer le produit');
    }

    this.refresh();
    return Number(data['id']);
  }

  async moveToCategory(productId: number, targetCategoryId: number): Promise<void> {
    const { data: productRow, error: productError } = await this.supabase.supabase
      .from('base_products')
      .select('id, category_id')
      .eq('household_id', this.householdService.householdId)
      .eq('id', productId)
      .maybeSingle();

    if (productError) {
      throwShoppingListFailure(productError, 'Impossible de charger le produit.');
    }

    if (!productRow) {
      throw new ProductNotFoundError();
    }

    const currentCategoryId = Number(productRow['category_id']);
    if (currentCategoryId === targetCategoryId) {
      return;
    }

    const { data: categories, error: categoriesError } = await this.supabase.supabase
      .from('base_categories')
      .select('id, list_type_id, type')
      .eq('household_id', this.householdService.householdId)
      .in('id', [currentCategoryId, targetCategoryId]);

    if (categoriesError) {
      throwShoppingListFailure(categoriesError, 'Impossible de charger les catégories.');
    }

    const categoryById = new Map(
      (categories ?? []).map((row) => [Number(row['id']), row as { list_type_id: number; type: BaseCategoryType }]),
    );
    const currentCategory = categoryById.get(currentCategoryId);
    const targetCategory = categoryById.get(targetCategoryId);

    if (!currentCategory || !targetCategory) {
      throw new CategoryNotFoundError();
    }

    if (Number(currentCategory.list_type_id) !== Number(targetCategory.list_type_id)) {
      throw new CategoryListTypeMismatchError();
    }

    if (targetCategory.type === 'meals') {
      throw new CategoryNotAssignableError();
    }

    const order = await this.getNextOrder(targetCategoryId);
    const changes: Partial<BaseProductInput> = {
      categoryId: targetCategoryId,
      order,
    };

    if (targetCategory.type === 'standard') {
      changes.quantity = undefined;
    } else if (targetCategory.type === 'ingredients') {
      const { data: fullProduct } = await this.supabase.supabase
        .from('base_products')
        .select('quantity')
        .eq('id', productId)
        .maybeSingle();

      const quantity = fullProduct?.['quantity'];
      if (quantity === null || quantity === undefined) {
        changes.quantity = 1;
      }
    }

    await this.update(productId, changes);
  }

  async update(id: number, changes: Partial<BaseProductInput>): Promise<void> {
    const payload: Record<string, unknown> = {};
    if (changes.categoryId !== undefined) {
      payload['category_id'] = changes.categoryId;
    }
    if (changes.name !== undefined) {
      payload['name'] = changes.name;
    }
    if ('quantity' in changes) {
      payload['quantity'] = changes.quantity ?? null;
    }
    if (changes.order !== undefined) {
      payload['order_index'] = changes.order;
    }

    if (Object.keys(payload).length === 0) {
      return;
    }

    const { error } = await this.supabase.supabase
      .from('base_products')
      .update(payload)
      .eq('household_id', this.householdService.householdId)
      .eq('id', id);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    this.refresh();
  }

  async delete(id: number): Promise<void> {
    const { error } = await this.supabase.supabase
      .from('base_products')
      .delete()
      .eq('household_id', this.householdService.householdId)
      .eq('id', id);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    this.refresh();
  }

  async getNextOrder(categoryId: number): Promise<number> {
    const { data, error } = await this.supabase.supabase
      .from('base_products')
      .select('order_index')
      .eq('household_id', this.householdService.householdId)
      .eq('category_id', categoryId)
      .order('order_index', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    return (data ? Number(data['order_index']) : -1) + 1;
  }

  async count(): Promise<number> {
    const { count, error } = await this.supabase.supabase
      .from('base_products')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', this.householdService.householdId);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    return count ?? 0;
  }

  private refresh(): void {
    this.refresh$.next();
  }
}
