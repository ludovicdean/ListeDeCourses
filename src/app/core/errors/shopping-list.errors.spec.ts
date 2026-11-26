import { getErrorMessage } from '@core/utils/error-message.utils';

import {
  BaseEmptyError,
  CategoryNotAssignableError,
  isShoppingListError,
  ListTypeCannotDisableError,
  MealDeleteNotDoneError,
  NoSelectionError,
  ProductNotFoundError,
  ShoppingListOperationError,
  throwShoppingListFailure,
} from './shopping-list.errors';

describe('shopping-list.errors', () => {
  it('identifies shopping list errors', () => {
    expect(isShoppingListError(new BaseEmptyError())).toBe(true);
    expect(isShoppingListError(new NoSelectionError())).toBe(true);
    expect(isShoppingListError(new MealDeleteNotDoneError())).toBe(true);
    expect(isShoppingListError(new Error('MEAL_DELETE_NOT_DONE'))).toBe(false);
    expect(isShoppingListError(new Error('other'))).toBe(false);
  });

  it('exposes stable error codes', () => {
    expect(new BaseEmptyError().code).toBe('BASE_EMPTY');
    expect(new NoSelectionError().code).toBe('NO_SELECTION');
    expect(new ListTypeCannotDisableError().code).toBe('LIST_TYPE_CANNOT_DISABLE');
    expect(new ProductNotFoundError().code).toBe('PRODUCT_NOT_FOUND');
    expect(new CategoryNotAssignableError().code).toBe('CATEGORY_NOT_ASSIGNABLE');
    expect(new ShoppingListOperationError("Impossible d'ajouter l'ingrédient").code).toBe(
      'OPERATION_FAILED',
    );
  });

  it('exposes a French message instead of the code', () => {
    expect(getErrorMessage(new MealDeleteNotDoneError())).toBe(
      'Cochez le repas comme réalisé avant de le supprimer.',
    );
    expect(getErrorMessage(new ListTypeCannotDisableError())).toBe(
      'La liste hebdomadaire ne peut pas être désactivée.',
    );
    expect(getErrorMessage(new ProductNotFoundError())).not.toBe('PRODUCT_NOT_FOUND');
  });

  it('wraps operational failures with a French fallback', () => {
    expect(() => throwShoppingListFailure(null, "Impossible d'ajouter l'ingrédient")).toThrow(
      ShoppingListOperationError,
    );

    try {
      throwShoppingListFailure({ message: 'connexion interrompue' }, 'Opération impossible');
    } catch (error) {
      expect(error).toBeInstanceOf(ShoppingListOperationError);
      expect(getErrorMessage(error)).toBe('connexion interrompue');
    }

    expect(() => throwShoppingListFailure(new NoSelectionError(), 'Opération impossible')).toThrow(
      NoSelectionError,
    );
  });
});