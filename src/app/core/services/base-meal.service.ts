import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, type Observable, switchMap } from 'rxjs';

import { throwShoppingListFailure } from '@core/errors/shopping-list.errors';
import { mapSupabaseBaseMeal } from '@core/database/supabase-mapper';
import type { BaseMeal, BaseMealInput } from '@core/models/base-meal.model';
import { HouseholdService } from './household.service';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class BaseMealService {
  private readonly supabase = inject(SupabaseService);
  private readonly householdService = inject(HouseholdService);
  private readonly refresh$ = new BehaviorSubject<void>(undefined);

  getMeals(listTypeId: number): Observable<BaseMeal[]> {
    return this.refresh$.pipe(
      switchMap(async () => {
        const { data, error } = await this.supabase.supabase
          .from('base_meals')
          .select('id, list_type_id, name, recipe_url, order_index')
          .eq('household_id', this.householdService.householdId)
          .eq('list_type_id', listTypeId)
          .order('order_index');

        if (error) {
          throwShoppingListFailure(error, 'Impossible de charger les repas.');
        }

        return (data ?? []).map(mapSupabaseBaseMeal);
      }),
    );
  }

  async create(input: BaseMealInput): Promise<number> {
    const { data, error } = await this.supabase.supabase
      .from('base_meals')
      .insert({
        user_id: this.supabase.userId,
        household_id: this.householdService.householdId,
        list_type_id: input.listTypeId,
        name: input.name,
        recipe_url: input.recipeUrl ?? null,
        order_index: input.order,
      })
      .select('id')
      .single();

    if (error || !data) {
      throwShoppingListFailure(error, 'Impossible de créer le repas');
    }

    this.refresh();
    return Number(data['id']);
  }

  async update(id: number, changes: Partial<BaseMealInput>): Promise<void> {
    const payload: Record<string, unknown> = {};
    if (changes.listTypeId !== undefined) {
      payload['list_type_id'] = changes.listTypeId;
    }
    if (changes.name !== undefined) {
      payload['name'] = changes.name;
    }
    if (changes.recipeUrl !== undefined) {
      payload['recipe_url'] = changes.recipeUrl ?? null;
    }
    if (changes.order !== undefined) {
      payload['order_index'] = changes.order;
    }

    if (Object.keys(payload).length === 0) {
      return;
    }

    const { error } = await this.supabase.supabase
      .from('base_meals')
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
      .from('base_meals')
      .delete()
      .eq('household_id', this.householdService.householdId)
      .eq('id', id);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    this.refresh();
  }

  async getNextOrder(listTypeId: number): Promise<number> {
    const { data, error } = await this.supabase.supabase
      .from('base_meals')
      .select('order_index')
      .eq('household_id', this.householdService.householdId)
      .eq('list_type_id', listTypeId)
      .order('order_index', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    return (data ? Number(data['order_index']) : -1) + 1;
  }

  async count(listTypeId: number): Promise<number> {
    const { count, error } = await this.supabase.supabase
      .from('base_meals')
      .select('id', { count: 'exact', head: true })
      .eq('household_id', this.householdService.householdId)
      .eq('list_type_id', listTypeId);

    if (error) {
      throwShoppingListFailure(error, 'Opération impossible');
    }

    return count ?? 0;
  }

  private refresh(): void {
    this.refresh$.next();
  }
}
