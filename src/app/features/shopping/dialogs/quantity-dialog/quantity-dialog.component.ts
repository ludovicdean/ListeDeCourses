import { afterNextRender, Component, DestroyRef, ElementRef, inject, viewChild } from '@angular/core';
import {
  type AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  type ValidationErrors,
  type ValidatorFn,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

export interface QuantityDialogData {
  productName: string;
  quantity: number;
  allowDecimal: boolean;
}

export interface QuantityDialogResult {
  quantity: number;
}

function quantityValidator(allowDecimal: boolean): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = String(control.value ?? '').trim().replace(',', '.');
    if (raw.length === 0) {
      return { required: true };
    }

    const quantity = allowDecimal ? Number(raw) : Number.parseInt(raw, 10);
    if (!Number.isFinite(quantity)) {
      return { invalid: true };
    }

    if (allowDecimal) {
      return quantity >= 0.01 ? null : { min: true };
    }

    return quantity >= 0 ? null : { min: true };
  };
}

@Component({
  selector: 'app-quantity-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
  ],
  templateUrl: './quantity-dialog.component.html',
  styleUrl: './quantity-dialog.component.scss',
})
export class QuantityDialogComponent {
  protected readonly dialogRef = inject(MatDialogRef<QuantityDialogComponent, QuantityDialogResult>);
  protected readonly data = inject<QuantityDialogData>(MAT_DIALOG_DATA);
  private readonly destroyRef = inject(DestroyRef);

  private readonly quantityInput = viewChild<ElementRef<HTMLInputElement>>('quantityInput');

  protected readonly form = new FormGroup({
    quantity: new FormControl(String(this.data.quantity), {
      nonNullable: true,
      validators: [Validators.required, quantityValidator(this.data.allowDecimal)],
    }),
  });

  constructor() {
    afterNextRender(() => {
      this.bindViewportReposition();
      window.setTimeout(() => this.focusQuantityInput(), 50);
    });
  }

  protected submit(): void {
    const typedValue = this.quantityInput()?.nativeElement.value ?? this.form.controls.quantity.value;
    this.form.controls.quantity.setValue(String(typedValue ?? '').trim());

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = String(this.form.controls.quantity.value).trim().replace(',', '.');
    const quantity = this.data.allowDecimal ? Number(raw) : Number.parseInt(raw, 10);
    if (!Number.isFinite(quantity)) {
      return;
    }

    this.dialogRef.close({ quantity });
  }

  private bindViewportReposition(): void {
    const viewport = window.visualViewport;
    if (!viewport) {
      return;
    }

    const sync = () => this.syncDialogWithViewport();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    sync();

    this.destroyRef.onDestroy(() => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
    });
  }

  private syncDialogWithViewport(): void {
    const viewport = window.visualViewport;
    if (!viewport) {
      return;
    }

    const margin = 12;
    const top = Math.max(margin, viewport.offsetTop + margin);
    this.dialogRef.updatePosition({ top: `${top}px` });

    const maxHeight = Math.max(160, viewport.height - margin * 2);
    const container = document.querySelector(
      '.quantity-dialog-panel .mat-mdc-dialog-container',
    ) as HTMLElement | null;
    if (container) {
      container.style.maxHeight = `${maxHeight}px`;
      container.style.overflowY = 'auto';
    }
  }

  private focusQuantityInput(): void {
    const input = this.quantityInput()?.nativeElement;
    if (!input) {
      return;
    }

    input.focus();
    input.select();
    window.setTimeout(() => this.syncDialogWithViewport(), 100);
  }
}
