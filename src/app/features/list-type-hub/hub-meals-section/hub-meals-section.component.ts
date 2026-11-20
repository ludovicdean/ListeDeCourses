import { ChangeDetectionStrategy, Component, DestroyRef, inject, input } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';

import { MEALS_CATEGORY_NAME } from '@core/constants/special-categories';
import type { ShoppingListItem } from '@core/models/shopping-list.model';
import { ConfirmService } from '@core/services/confirm.service';
import { NotificationService } from '@core/services/notification.service';
import { ShoppingListService } from '@core/services/shopping-list.service';
import { getErrorMessage } from '@core/utils/error-message.utils';
import {
  MealDialogComponent,
  type MealDialogResult,
} from '@features/base/dialogs/meal-dialog/meal-dialog.component';

@Component({
  selector: 'app-hub-meals-section',
  imports: [MatListModule, MatCheckboxModule, MatButtonModule, MatIconModule, MatDialogModule],
  templateUrl: './hub-meals-section.component.html',
  styleUrl: './hub-meals-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HubMealsSectionComponent {
  readonly meals = input.required<ShoppingListItem[]>();

  protected readonly mealsCategoryName = MEALS_CATEGORY_NAME;

  private readonly shoppingListService = inject(ShoppingListService);
  private readonly dialog = inject(MatDialog);
  private readonly confirmService = inject(ConfirmService);
  private readonly notificationService = inject(NotificationService);
  private readonly destroyRef = inject(DestroyRef);

  protected async toggleMealDone(meal: ShoppingListItem, done: boolean): Promise<void> {
    if (meal.id === undefined) {
      return;
    }

    await this.shoppingListService.updateItem(meal.id, { mealDone: done });
  }

  protected openEditDialog(meal: ShoppingListItem): void {
    if (meal.id === undefined) {
      return;
    }

    const dialogRef = this.dialog.open<
      MealDialogComponent,
      { meal?: { name: string; recipeUrl?: string } },
      MealDialogResult
    >(MealDialogComponent, {
      data: {
        meal: { name: meal.productName, recipeUrl: meal.recipeUrl },
      },
      width: '360px',
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(async (result) => {
      if (!result || meal.id === undefined) {
        return;
      }

      await this.shoppingListService.updateMealItem(meal.id, result.name, result.recipeUrl);
    });
  }

  protected async deleteMeal(meal: ShoppingListItem): Promise<void> {
    if (meal.id === undefined || !meal.mealDone) {
      return;
    }

    const confirmed = await this.confirmService.confirm({
      title: 'Supprimer le repas',
      message: `Supprimer « ${meal.productName} » de cette liste ?`,
      confirmLabel: 'Supprimer',
    });

    if (!confirmed) {
      return;
    }

    try {
      await this.shoppingListService.deleteItem(meal.id);
    } catch (error) {
      if (error instanceof Error && error.message === 'MEAL_DELETE_NOT_DONE') {
        this.notificationService.error('Cochez le repas comme réalisé avant de le supprimer.');
        return;
      }

      this.notificationService.error(getErrorMessage(error));
    }
  }
}
