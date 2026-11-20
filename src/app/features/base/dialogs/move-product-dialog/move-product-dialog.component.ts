import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';

import type { BaseCategory } from '@core/models/base-category.model';

export interface MoveProductDialogData {
  productName: string;
  categories: BaseCategory[];
}

export interface MoveProductDialogResult {
  categoryId: number;
}

@Component({
  selector: 'app-move-product-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
  ],
  templateUrl: './move-product-dialog.component.html',
  styleUrl: './move-product-dialog.component.scss',
})
export class MoveProductDialogComponent {
  protected readonly dialogRef = inject(MatDialogRef<MoveProductDialogComponent, MoveProductDialogResult>);
  protected readonly data = inject<MoveProductDialogData>(MAT_DIALOG_DATA);

  protected readonly form = new FormGroup({
    categoryId: new FormControl<number | null>(this.data.categories[0]?.id ?? null, {
      validators: [Validators.required],
    }),
  });

  protected submit(): void {
    if (this.form.invalid) {
      return;
    }

    const categoryId = this.form.controls.categoryId.value;
    if (categoryId === null) {
      return;
    }

    this.dialogRef.close({ categoryId });
  }
}
