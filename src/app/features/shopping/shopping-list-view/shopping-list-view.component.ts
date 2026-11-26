import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { filter, firstValueFrom, of, switchMap } from 'rxjs';

import { PageHeaderComponent } from '@app/shared/page-header/page-header.component';
import type { ShoppingListStatus } from '@core/models/shopping-list.model';

import {
  IngredientDialogComponent,
  type IngredientDialogResult,
} from '@features/base/dialogs/ingredient-dialog/ingredient-dialog.component';
import { MealDialogComponent, type MealDialogResult } from '@features/base/dialogs/meal-dialog/meal-dialog.component';
import {
  QuantityDialogComponent,
  type QuantityDialogResult,
} from '@features/shopping/dialogs/quantity-dialog/quantity-dialog.component';
import {
  INGREDIENTS_CATEGORY_NAME,
  MEALS_CATEGORY_NAME,
  PICKED_IN_STORE_CATEGORY_NAME,
} from '@core/constants/special-categories';
import {
  isMealItem,
  type ShoppingListCategoryGroup,
  type ShoppingListItem,
} from '@core/models/shopping-list.model';
import { BaseListTypeService } from '@core/services/base-list-type.service';
import { ConfirmService } from '@core/services/confirm.service';
import { NotificationService } from '@core/services/notification.service';
import { ShoppingListService } from '@core/services/shopping-list.service';
import { getErrorMessage } from '@core/utils/error-message.utils';
import { routeParamNumber$ } from '@core/utils/route-param.utils';

@Component({
  selector: 'app-shopping-list-view',
  imports: [
    PageHeaderComponent,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    MatDialogModule,
  ],
  templateUrl: './shopping-list-view.component.html',
  styleUrl: './shopping-list-view.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShoppingListViewComponent {
  private readonly shoppingListService = inject(ShoppingListService);
  private readonly baseListTypeService = inject(BaseListTypeService);
  private readonly dialog = inject(MatDialog);
  private readonly confirmService = inject(ConfirmService);
  private readonly notificationService = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  private readonly listId$ = routeParamNumber$('id').pipe(filter((id) => id > 0));

  protected readonly listId = toSignal(this.listId$, { initialValue: 0 });

  protected readonly list = toSignal(
    this.listId$.pipe(switchMap((id) => this.shoppingListService.getById(id))),
  );

  protected readonly listType = toSignal(
    this.listId$.pipe(
      switchMap((id) => this.shoppingListService.getById(id)),
      switchMap((list) =>
        list ? this.baseListTypeService.getById(list.listTypeId) : of(undefined),
      ),
    ),
  );

  protected readonly groups = signal<ShoppingListCategoryGroup[]>([]);
  protected readonly groupsError = signal<string | null>(null);

  constructor() {
    this.listId$
      .pipe(
        switchMap((id) => this.shoppingListService.getGroupedItems(id)),
        takeUntilDestroyed(),
      )
      .subscribe((load) => {
        this.groups.set(load.groups);
        this.groupsError.set(
          load.error === null
            ? null
            : getErrorMessage(load.error, 'Impossible de charger les articles de la liste.'),
        );
      });
  }

  private readonly mealsLoad = toSignal(
    this.listId$.pipe(switchMap((id) => this.shoppingListService.getMealsForList(id))),
    { initialValue: { meals: [], error: null } },
  );

  protected readonly meals = computed(() => this.mealsLoad().meals);

  protected readonly mealsError = computed(() => {
    const error = this.mealsLoad().error;
    return error === null
      ? null
      : getErrorMessage(error, 'Impossible de charger les repas.');
  });

  protected retryLoad(): void {
    this.shoppingListService.reloadHub();
  }

  protected readonly MEALS_CATEGORY_NAME = MEALS_CATEGORY_NAME;

  protected isSpecialCategory(categoryName: string): boolean {
    return this.isIngredientsCategory(categoryName) || this.isMealsCategory(categoryName);
  }

  protected isIngredientsCategory(categoryName: string): boolean {
    return categoryName === INGREDIENTS_CATEGORY_NAME;
  }

  protected isMealsCategory(categoryName: string): boolean {
    return categoryName === MEALS_CATEGORY_NAME;
  }

  protected isPickedInStoreCategory(categoryName: string): boolean {
    return categoryName === PICKED_IN_STORE_CATEGORY_NAME;
  }

  protected showMealsSection(): boolean {
    if (!Boolean(this.listType()?.hasMealCategories)) {
      return false;
    }

    if (this.meals().length > 0) {
      return true;
    }

    return this.list()?.status === 'preparing';
  }

  protected isSessionMeal(item: ShoppingListItem): boolean {
    return item.id !== undefined;
  }

  protected formatQuantity(quantity: number): string {
    return String(quantity);
  }

  protected hubBackLabel(): string {
    const typeName = this.listType()?.name;
    return typeName ? `Retour au hub ${typeName}` : 'Retour au hub';
  }

  protected statusLabel(status: ShoppingListStatus): string {
    switch (status) {
      case 'preparing':
        return 'Préparation';
      case 'shopping':
        return 'En magasin';
      case 'completed':
        return 'Terminée';
    }
  }

  protected openAddDialog(categoryName: string): void {
    const list = this.list();
    if (list?.id === undefined || list.status !== 'preparing') {
      return;
    }

    if (categoryName === INGREDIENTS_CATEGORY_NAME) {
      this.openIngredientDialog(list.id);
      return;
    }

    if (categoryName === MEALS_CATEGORY_NAME) {
      this.openMealDialog(list.id);
    }
  }

  protected openEditDialog(item: ShoppingListItem): void {
    const list = this.list();
    if (list?.id === undefined || item.id === undefined || list.status !== 'preparing') {
      return;
    }

    if (item.itemType === 'ingredient') {
      this.openIngredientDialog(list.id, item);
      return;
    }

    if (item.itemType === 'meal') {
      this.openMealDialog(list.id, item);
    }
  }

  protected async toggleSelected(item: ShoppingListItem, checked: boolean): Promise<void> {
    if (item.id === undefined) {
      return;
    }

    await this.shoppingListService.updateItem(item.id, { checked });
  }

  protected async togglePickedUp(item: ShoppingListItem, pickedUp: boolean): Promise<void> {
    if (item.id === undefined) {
      return;
    }

    await this.shoppingListService.updateItem(item.id, { pickedUp });
  }

  protected onProductRowActivate(
    event: MouseEvent,
    item: ShoppingListItem,
    status: ShoppingListStatus,
  ): void {
    if (this.isProductRowControlTarget(event.target)) {
      return;
    }

    void this.toggleProductRow(item, status);
  }

  protected onProductRowKeydown(
    event: KeyboardEvent,
    item: ShoppingListItem,
    status: ShoppingListStatus,
  ): void {
    if (status === 'completed') {
      return;
    }

    if (event.key !== 'Enter' && event.key !== ' ') {
      return;
    }

    event.preventDefault();
    void this.toggleProductRow(item, status);
  }

  private isProductRowControlTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }

    return Boolean(
      target.closest('button, a, .list-item__item-actions, .list-item__defer, .product-row__qty-btn'),
    );
  }

  private async toggleProductRow(item: ShoppingListItem, status: ShoppingListStatus): Promise<void> {
    if (status === 'preparing') {
      await this.toggleSelected(item, !item.checked);
      return;
    }

    if (status === 'shopping') {
      await this.togglePickedUp(item, !item.pickedUp);
    }
  }

  protected async toggleMealDone(meal: ShoppingListItem, done: boolean): Promise<void> {
    if (meal.id === undefined) {
      return;
    }

    await this.shoppingListService.updateItem(meal.id, { mealDone: done });
  }

  protected async openQuantityDialog(item: ShoppingListItem, event: Event): Promise<void> {
    event.stopPropagation();

    if (item.id === undefined) {
      return;
    }

    const dialogRef = this.dialog.open<
      QuantityDialogComponent,
      { productName: string; quantity: number; allowDecimal: boolean },
      QuantityDialogResult
    >(QuantityDialogComponent, {
      data: {
        productName: item.productName,
        quantity: item.quantity,
        allowDecimal: item.itemType === 'ingredient',
      },
      width: '320px',
      maxWidth: '95vw',
      autoFocus: false,
      restoreFocus: true,
      panelClass: 'quantity-dialog-panel',
    });

    const result = await firstValueFrom(dialogRef.afterClosed());
    if (result == null) {
      return;
    }

    await this.applyItemQuantity(item.id, item.itemType, result.quantity);
  }

  private patchItemQuantityInView(itemId: number, quantity: number, checked: boolean): void {
    this.groups.update((groups) =>
      groups.map((group) => ({
        ...group,
        items: group.items.map((row) =>
          row.id === itemId ? { ...row, quantity, checked } : row,
        ),
      })),
    );
  }

  private async applyItemQuantity(
    itemId: number,
    itemType: ShoppingListItem['itemType'],
    quantity: number,
  ): Promise<void> {
    const nextQuantity =
      quantity <= 0
        ? 0
        : Math.max(itemType === 'ingredient' ? 0.01 : 1, quantity);
    const checked = nextQuantity > 0;

    this.patchItemQuantityInView(itemId, nextQuantity, checked);

    try {
      if (nextQuantity <= 0) {
        await this.shoppingListService.updateItem(itemId, { quantity: 0, checked: false });
      } else {
        await this.shoppingListService.updateItem(itemId, {
          quantity: nextQuantity,
          checked: true,
        });
      }
      this.shoppingListService.reloadGroupedItems();
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
      this.shoppingListService.reloadGroupedItems();
    } finally {
      this.changeDetectorRef.markForCheck();
    }
  }

  protected async deleteItem(item: ShoppingListItem): Promise<void> {
    if (item.id === undefined) {
      return;
    }

    if (isMealItem(item) && !item.mealDone) {
      return;
    }

    const confirmed = await this.confirmService.confirm({
      title: 'Supprimer l\'élément',
      message: `Supprimer « ${item.productName} » de cette liste ?`,
      confirmLabel: 'Supprimer',
    });

    if (!confirmed) {
      return;
    }

    try {
      await this.shoppingListService.deleteItem(item.id);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async validateList(): Promise<void> {
    const listValue = this.list();
    if (listValue?.id === undefined) {
      return;
    }

    try {
      await this.shoppingListService.validateList(listValue.id);
      this.notificationService.info('Liste prête pour le magasin.');
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async deferToNextList(item: ShoppingListItem, event: Event): Promise<void> {
    event.stopPropagation();

    const listValue = this.list();
    if (listValue?.id === undefined || item.id === undefined || listValue.status !== 'shopping') {
      return;
    }

    if (item.pickedUp) {
      return;
    }

    try {
      await this.shoppingListService.deferItemToFollowUpList(listValue.id, item.id);
      this.notificationService.info(`« ${item.productName} » reporté à la prochaine liste.`);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async completeList(): Promise<void> {
    const listValue = this.list();
    if (listValue?.id === undefined) {
      return;
    }

    const confirmed = await this.confirmService.confirm({
      title: 'Terminer les courses',
      message:
        `Terminer la session « ${listValue.name} » ? Les articles non cochés seront reportés sur la prochaine liste de courses.`,
      confirmLabel: 'Terminer',
    });

    if (!confirmed) {
      return;
    }

    try {
      await this.shoppingListService.updateStatus(listValue.id, 'completed');
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async reopenForEditing(): Promise<void> {
    const listValue = this.list();
    if (listValue?.id === undefined || listValue.status === 'preparing') {
      return;
    }

    try {
      await this.shoppingListService.reopenForEditing(listValue.id);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  private openIngredientDialog(listId: number, item?: ShoppingListItem): void {
    const dialogRef = this.dialog.open<
      IngredientDialogComponent,
      { ingredient?: { name: string; quantity?: number } },
      IngredientDialogResult
    >(IngredientDialogComponent, {
      data: {
        ingredient: item
          ? { name: item.productName, quantity: item.quantity }
          : undefined,
      },
      width: '360px',
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async (result) => {
      if (!result) {
        return;
      }

      try {
        if (item?.id !== undefined) {
          await this.shoppingListService.updateIngredientItem(item.id, result.name, result.quantity);
          return;
        }

        await this.shoppingListService.addIngredient(listId, result.name, result.quantity);
      } catch (error) {
        this.notificationService.error(getErrorMessage(error));
      }
    });
  }

  private openMealDialog(listId: number, item?: ShoppingListItem): void {
    const dialogRef = this.dialog.open<
      MealDialogComponent,
      { meal?: { name: string; recipeUrl?: string } },
      MealDialogResult
    >(MealDialogComponent, {
      data: {
        meal: item ? { name: item.productName, recipeUrl: item.recipeUrl } : undefined,
      },
      width: '360px',
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async (result) => {
      if (!result) {
        return;
      }

      try {
        if (item?.id !== undefined) {
          await this.shoppingListService.updateMealItem(item.id, result.name, result.recipeUrl);
          return;
        }

        await this.shoppingListService.addMeal(listId, result.name, result.recipeUrl);
      } catch (error) {
        this.notificationService.error(getErrorMessage(error));
      }
    });
  }
}
