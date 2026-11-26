export type ShoppingListErrorCode =
  | 'BASE_EMPTY'
  | 'NO_SELECTION'
  | 'LIST_TYPE_NOT_FOUND'
  | 'LIST_TYPE_CANNOT_DISABLE'
  | 'WEEKLY_LIST_TYPE_MISSING'
  | 'MEAL_DELETE_NOT_DONE'
  | 'MEAL_CANNOT_BE_DEFERRED'
  | 'DEFER_NOT_IN_STORE'
  | 'ITEM_NOT_ON_LIST'
  | 'PRODUCT_NOT_FOUND'
  | 'CATEGORY_NOT_FOUND'
  | 'CATEGORY_LIST_TYPE_MISMATCH'
  | 'CATEGORY_NOT_ASSIGNABLE'
  | 'OPERATION_FAILED';

export class ShoppingListError extends Error {
  constructor(
    message: string,
    readonly code: ShoppingListErrorCode,
  ) {
    super(message);
    this.name = 'ShoppingListError';
  }
}

export class BaseEmptyError extends ShoppingListError {
  constructor() {
    super(
      'La liste de base est vide. Configurez-la d\'abord via « Modifier la liste de base ».',
      'BASE_EMPTY',
    );
  }
}

export class NoSelectionError extends ShoppingListError {
  constructor() {
    super('Cochez au moins un produit avant de passer en magasin.', 'NO_SELECTION');
  }
}

export class ListTypeNotFoundError extends ShoppingListError {
  constructor() {
    super('Type de liste introuvable.', 'LIST_TYPE_NOT_FOUND');
  }
}

export class ListTypeCannotDisableError extends ShoppingListError {
  constructor() {
    super('La liste hebdomadaire ne peut pas être désactivée.', 'LIST_TYPE_CANNOT_DISABLE');
  }
}

export class WeeklyListTypeMissingError extends ShoppingListError {
  constructor() {
    super('La liste hebdomadaire est introuvable.', 'WEEKLY_LIST_TYPE_MISSING');
  }
}

export class MealDeleteNotDoneError extends ShoppingListError {
  constructor() {
    super('Cochez le repas comme réalisé avant de le supprimer.', 'MEAL_DELETE_NOT_DONE');
  }
}

export class MealCannotBeDeferredError extends ShoppingListError {
  constructor() {
    super('Les repas ne peuvent pas être reportés de cette façon.', 'MEAL_CANNOT_BE_DEFERRED');
  }
}

export class DeferNotInStoreError extends ShoppingListError {
  constructor() {
    super(
      'Seules les listes en magasin permettent de reporter un article.',
      'DEFER_NOT_IN_STORE',
    );
  }
}

export class ItemNotOnListError extends ShoppingListError {
  constructor() {
    super('Article introuvable sur cette liste.', 'ITEM_NOT_ON_LIST');
  }
}

export class ProductNotFoundError extends ShoppingListError {
  constructor() {
    super('Produit introuvable.', 'PRODUCT_NOT_FOUND');
  }
}

export class CategoryNotFoundError extends ShoppingListError {
  constructor() {
    super('Catégorie introuvable.', 'CATEGORY_NOT_FOUND');
  }
}

export class CategoryListTypeMismatchError extends ShoppingListError {
  constructor() {
    super(
      'La catégorie cible n\'appartient pas au même type de liste.',
      'CATEGORY_LIST_TYPE_MISMATCH',
    );
  }
}

export class CategoryNotAssignableError extends ShoppingListError {
  constructor() {
    super('Cette catégorie ne peut pas recevoir de produit.', 'CATEGORY_NOT_ASSIGNABLE');
  }
}

export class ShoppingListOperationError extends ShoppingListError {
  constructor(message: string) {
    super(message, 'OPERATION_FAILED');
  }
}

export function isShoppingListError(error: unknown): error is ShoppingListError {
  return error instanceof ShoppingListError;
}

export function throwShoppingListFailure(error: unknown, fallback: string): never {
  if (isShoppingListError(error)) {
    throw error;
  }

  throw new ShoppingListOperationError(messageFromUnknown(error, fallback));
}

function messageFromUnknown(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.length > 0) {
    return error.message;
  }

  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === 'string' && message.length > 0) {
      return message;
    }
  }

  return fallback;
}
