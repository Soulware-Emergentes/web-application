import { DatePipe } from '@angular/common';
import { Component, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { catchError, map, of, switchMap } from 'rxjs';
import { BeneficiariesApi } from '../beneficiaries/beneficiaries-api';
import { BeneficiaryFollowUp, PoiTasksApi } from './poi-tasks-api';

/** A follow-up visit as POI planned it, with the name of the beneficiary it was planned for. */
interface PlannedVisit {
  followUp: BeneficiaryFollowUp;
  /** Null when nobody in the registry holds the beneficiary's document, or the registry could not be asked. */
  beneficiaryName: string | null;
  /** Whether the registry could not be asked who holds the document. */
  isNameUnknown: boolean;
}

/**
 * The follow-up visit a field sheet delivers, as POI planned it: who it was for and who was given it,
 * so a reviewer can tell the field sheet records that visit and not another.
 */
@Component({
  selector: 'app-follow-up-task-card',
  imports: [DatePipe, TranslocoPipe],
  host: { class: 'flex flex-col gap-sm rounded-md border border-border-default bg-bg-muted px-lg py-md' },
  template: `
    <h3 class="text-label-md text-text-primary">{{ 'followUpTask.title' | transloco }}</h3>
    @if (visit.error()) {
      <p role="alert" class="text-body-sm text-status-error-text">{{ 'followUpTask.loadFailed' | transloco }}</p>
    } @else if (visit.value(); as planned) {
      <dl class="grid grid-cols-[auto_1fr] gap-x-lg gap-y-xs text-body-sm">
        <dt class="text-text-secondary">{{ 'followUpTask.beneficiary' | transloco }}</dt>
        <dd class="text-text-primary">
          @if (planned.isNameUnknown) {
            <span role="alert" class="block text-status-error-text">{{ 'followUpTask.nameLookupFailed' | transloco }}</span>
          } @else {
            <span class="block font-semibold">{{ planned.beneficiaryName ?? ('followUpTask.notInRegistry' | transloco) }}</span>
          }
          {{ 'createPlot.documentTypes.' + planned.followUp.beneficiary.documentType | transloco }}
          {{ planned.followUp.beneficiary.documentNumber }}
        </dd>
        <dt class="text-text-secondary">{{ 'followUpTask.description' | transloco }}</dt>
        <dd class="text-text-primary">{{ planned.followUp.description }}</dd>
        <dt class="text-text-secondary">{{ 'followUpTask.responsible' | transloco }}</dt>
        <dd [class]="planned.followUp.responsibleId === submittedBy() ? 'text-text-primary' : 'text-status-warning-text'">
          {{ (planned.followUp.responsibleId === submittedBy() ? 'followUpTask.responsibleIsSubmitter' : 'followUpTask.responsibleIsOther') | transloco }}
        </dd>
        <dt class="text-text-secondary">{{ 'followUpTask.status' | transloco }}</dt>
        <dd class="text-text-primary">{{ 'followUps.statuses.' + planned.followUp.status | transloco }}</dd>
        @if (planned.followUp.executionDate) {
          <dt class="text-text-secondary">{{ 'followUpTask.executionDate' | transloco }}</dt>
          <dd class="text-text-primary">{{ planned.followUp.executionDate | date: 'yyyy-MM-dd' }}</dd>
        }
      </dl>
    } @else {
      <p role="status" class="text-body-sm text-text-secondary">{{ 'followUpTask.loading' | transloco }}</p>
    }
  `,
})
export class FollowUpTaskCard {
  private readonly poiTasksApi = inject(PoiTasksApi);
  private readonly beneficiariesApi = inject(BeneficiariesApi);

  readonly taskCode = input.required<string>();
  /** The field agent who submitted the field sheet, by their id in staff. */
  readonly submittedBy = input.required<string>();

  protected readonly visit = rxResource({
    params: () => this.taskCode(),
    stream: ({ params: code }) =>
      this.poiTasksApi.followUp(code).pipe(
        switchMap((followUp) =>
          this.beneficiariesApi
            .nameOf({ type: followUp.beneficiary.documentType, number: followUp.beneficiary.documentNumber })
            .pipe(
              map((beneficiaryName): PlannedVisit => ({ followUp, beneficiaryName, isNameUnknown: false })),
              catchError(() => of<PlannedVisit>({ followUp, beneficiaryName: null, isNameUnknown: true })),
            ),
        ),
      ),
  });
}
