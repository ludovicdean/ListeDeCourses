import type { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { MatDialog } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

import type { BaseProduct } from '@core/models/base-product.model';
import { BaseCategoryService } from '@core/services/base-category.service';
import { BaseProductService } from '@core/services/base-product.service';
import { NotificationService } from '@core/services/notification.service';
import { getErrorMessage } from '@core/utils/error-message.utils';
import {
  MoveProductDialogComponent,
  type MoveProductDialogData,
  type MoveProductDialogResult,
} from '@features/base/dialogs/move-product-dialog/move-product-dialog.component';

export async function openMoveProductDialog(options: {
  dialog: MatDialog;
  destroyRef: DestroyRef;
  baseCategoryService: BaseCategoryService;
  baseProductService: BaseProductService;
  notificationService: NotificationService;
  product: BaseProduct;
  listTypeId: number;
  currentCategoryId: number;
}): Promise<void> {
  const {
    dialog,
    destroyRef,
    baseCategoryService,
    baseProductService,
    notificationService,
    product,
    listTypeId,
    currentCategoryId,
  } = options;

  if (product.id === undefined) {
    return;
  }

  const allCategories = await firstValueFrom(
    baseCategoryService.getProductAssignableCategories(listTypeId),
  );
  const categories = allCategories.filter(
    (category) => category.id !== undefined && category.id !== currentCategoryId,
  );

  const dialogRef = dialog.open<
    MoveProductDialogComponent,
    MoveProductDialogData,
    MoveProductDialogResult
  >(MoveProductDialogComponent, {
    data: {
      productName: product.name,
      categories,
    },
    width: '360px',
  });

  dialogRef
    .afterClosed()
    .pipe(takeUntilDestroyed(destroyRef))
    .subscribe(async (result) => {
      if (!result) {
        return;
      }

      try {
        await baseProductService.moveToCategory(product.id!, result.categoryId);
      } catch (error) {
        notificationService.error(getErrorMessage(error));
      }
    });
}
