import { TestBed } from '@angular/core/testing';

import {
  MealDeleteNotDoneError,
  ShoppingListOperationError,
} from '@core/errors/shopping-list.errors';
import { getErrorMessage } from '@core/utils/error-message.utils';

import { HouseholdService } from './household.service';
import {
  ShoppingListItemService,
  type GroupedItemsLoad,
  type MealsLoad,
} from './shopping-list-item.service';
import { SupabaseService } from './supabase.service';

describe('ShoppingListItemService errors', () => {
  it('reports a grouped-items failure and keeps listening for the next refresh', async () => {
    let failList = true;
    const { service } = setup(() =>
      failList
        ? { data: null, error: { message: 'connexion interrompue' } }
        : { data: null, error: null },
    );

    const loads: GroupedItemsLoad[] = [];
    service.getGroupedItems(1).subscribe((load) => loads.push(load));
    await settle();

    expect(loads[0].groups).toEqual([]);
    expect(loads[0].error).toBeInstanceOf(ShoppingListOperationError);
    expect(getErrorMessage(loads[0].error)).toBe('connexion interrompue');

    failList = false;
    service.invalidate();
    await settle();

    expect(loads[1]).toEqual({ groups: [], error: null });
  });

  it('reports a meals failure and keeps listening for the next refresh', async () => {
    let failList = true;
    const { service } = setup(() =>
      failList
        ? { data: null, error: { message: 'connexion interrompue' } }
        : { data: null, error: null },
    );

    const loads: MealsLoad[] = [];
    service.getMealsForList(1).subscribe((load) => loads.push(load));
    await settle();

    expect(loads[0].meals).toEqual([]);
    expect(loads[0].error).toBeInstanceOf(ShoppingListOperationError);

    failList = false;
    service.invalidate();
    await settle();

    expect(loads[1]).toEqual({ meals: [], error: null });
  });

  it('wraps add-ingredient failures as shopping list errors', async () => {
    const { service } = setup(() => ({
      data: null,
      error: { message: "Impossible d'ajouter l'ingrédient" },
    }));

    await expect(service.addIngredient(1, 'sel', 1)).rejects.toBeInstanceOf(ShoppingListOperationError);
  });

  it('refuses to delete a meal that is not done', async () => {
    const { service } = setup(() => ({
      data: { item_type: 'meal', category_name: 'Repas', meal_done: false },
      error: null,
    }));

    await expect(service.deleteItem(3)).rejects.toBeInstanceOf(MealDeleteNotDoneError);
  });
});

function setup(result: () => { data: unknown; error: { message: string } | null }): {
  service: ShoppingListItemService;
} {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SupabaseService,
        useValue: { supabase: { from: () => new Query(result) } } as unknown as SupabaseService,
      },
      {
        provide: HouseholdService,
        useValue: { householdId: 7 } as unknown as HouseholdService,
      },
    ],
  });

  return { service: TestBed.inject(ShoppingListItemService) };
}

class Query implements PromiseLike<{ data: unknown; error: { message: string } | null }> {
  constructor(
    private readonly result: () => { data: unknown; error: { message: string } | null },
  ) {}

  select(): this {
    return this;
  }

  eq(): this {
    return this;
  }

  neq(): this {
    return this;
  }

  or(): this {
    return this;
  }

  in(): this {
    return this;
  }

  limit(): this {
    return this;
  }

  insert(): this {
    return this;
  }

  update(): this {
    return this;
  }

  delete(): this {
    return this;
  }

  order(): this {
    return this;
  }

  single(): Promise<{ data: unknown; error: { message: string } | null }> {
    return Promise.resolve(this.result());
  }

  maybeSingle(): Promise<{ data: unknown; error: { message: string } | null }> {
    return Promise.resolve(this.result());
  }

  then<TResult1, TResult2 = never>(
    onfulfilled?:
      | ((value: { data: unknown; error: { message: string } | null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.result()).then(onfulfilled, onrejected);
  }
}

function settle(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}
