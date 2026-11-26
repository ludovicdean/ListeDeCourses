import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { PageHeaderComponent } from '@app/shared/page-header/page-header.component';
import { combineLatest, map, switchMap } from 'rxjs';

import { HubMealsSectionComponent } from '@features/list-type-hub/hub-meals-section/hub-meals-section.component';
import { SessionCardComponent } from '@features/list-type-hub/session-card/session-card.component';
import { getListTypeMeta } from '@core/constants/list-type.config';
import { ConfirmService } from '@core/services/confirm.service';
import { NotificationService } from '@core/services/notification.service';
import { ShoppingListService } from '@core/services/shopping-list.service';
import { getErrorMessage } from '@core/utils/error-message.utils';
import { routeParamNumber$ } from '@core/utils/route-param.utils';

@Component({
  selector: 'app-list-type-hub',
  imports: [
    RouterLink,
    PageHeaderComponent,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatDialogModule,
    SessionCardComponent,
    HubMealsSectionComponent,
  ],
  templateUrl: './list-type-hub.component.html',
  styleUrl: './list-type-hub.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListTypeHubComponent {
  private readonly router = inject(Router);
  private readonly shoppingListService = inject(ShoppingListService);
  private readonly confirmService = inject(ConfirmService);
  private readonly notificationService = inject(NotificationService);

  private readonly listTypeId$ = routeParamNumber$('listTypeId');

  protected readonly vm = toSignal(
    this.listTypeId$.pipe(
      switchMap((listTypeId) =>
        combineLatest([
          this.shoppingListService.watchListTypeHub(listTypeId),
          this.shoppingListService.getRecentHubMeals(listTypeId),
        ]).pipe(
          map(([data, hubMeals]) => {
            const activeSessions = data.sessions.filter((session) => session.status !== 'completed');
            const completedSessions = data.sessions.filter((session) => session.status === 'completed');

            return {
              listTypeId,
              listType: data.listType,
              activeSessions,
              completedSessions,
              hubMeals,
              error: data.error ?? null,
            };
          }),
        ),
      ),
    ),
    {
      initialValue: {
        listTypeId: 0,
        listType: undefined,
        activeSessions: [],
        completedSessions: [],
        hubMeals: [],
        error: null,
      },
    },
  );

  protected readonly hubError = computed(() => {
    const error = this.vm().error;
    return error == null ? null : getErrorMessage(error, 'Impossible de charger les sessions.');
  });

  protected retryHub(): void {
    this.shoppingListService.reloadHub();
  }

  protected getMeta(name: string) {
    return getListTypeMeta(name);
  }

  protected async createNewList(listTypeId: number): Promise<void> {
    try {
      const listId = await this.shoppingListService.createFromBase(listTypeId);
      await this.router.navigate(['/list', listId]);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async openList(sessionId: number): Promise<void> {
    await this.router.navigate(['/list', sessionId]);
  }

  protected async editList(sessionId: number): Promise<void> {
    try {
      const list = await this.shoppingListService.getSessionById(sessionId);
      if (!list) {
        return;
      }

      if (list.status === 'preparing') {
        await this.router.navigate(['/list', sessionId]);
        return;
      }

      await this.shoppingListService.reopenForEditing(sessionId);
      await this.router.navigate(['/list', sessionId]);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async validateList(sessionId: number): Promise<void> {
    try {
      await this.shoppingListService.validateList(sessionId);
      this.notificationService.info('Liste prête pour le magasin.');
      await this.router.navigate(['/list', sessionId]);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async completeList(sessionId: number): Promise<void> {
    try {
      const list = await this.shoppingListService.getSessionById(sessionId);
      const label = list?.name?.trim() || 'cette session';
      const confirmed = await this.confirmService.confirm({
        title: 'Terminer les courses',
        message: `Terminer la session « ${label} » ?`,
        confirmLabel: 'Terminer',
      });

      if (!confirmed) {
        return;
      }

      await this.shoppingListService.updateStatus(sessionId, 'completed');
      await this.router.navigate(['/list', sessionId]);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }

  protected async deleteList(sessionId: number): Promise<void> {
    try {
      const list = await this.shoppingListService.getSessionById(sessionId);
      const label = list?.name?.trim() || 'cette session';
      const confirmed = await this.confirmService.confirm({
        title: 'Supprimer la session',
        message: `Supprimer la session « ${label} » ?`,
        confirmLabel: 'Supprimer',
      });

      if (!confirmed) {
        return;
      }

      await this.shoppingListService.delete(sessionId);
    } catch (error) {
      this.notificationService.error(getErrorMessage(error));
    }
  }
}
