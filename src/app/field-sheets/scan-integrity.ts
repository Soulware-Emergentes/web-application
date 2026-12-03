import { DatePipe } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { TranslocoPipe } from '@jsverse/transloco';
import { FieldSheetsApi, ScanIntegrity as Integrity } from './field-sheets-api';

/**
 * How a scan's integrity stands: altered since it was submitted, vouched for by the blockchain,
 * contradicted by it, intact while its anchoring is sent or not yet sent, or never fingerprinted.
 */
type IntegrityState = 'altered' | 'verified' | 'contradicted' | 'anchoring' | 'unanchored' | 'unrecorded';

const TONES: Record<IntegrityState, string> = {
  altered: 'bg-status-error-subtle text-status-error-text',
  verified: 'bg-status-success-subtle text-status-success-text',
  contradicted: 'bg-status-error-subtle text-status-error-text',
  anchoring: 'bg-status-info-subtle text-status-info-text',
  unanchored: 'bg-status-info-subtle text-status-info-text',
  unrecorded: 'bg-status-neutral-subtle text-status-neutral-text',
};
const DOTS: Record<IntegrityState, string> = {
  altered: 'bg-status-error',
  verified: 'bg-status-success',
  contradicted: 'bg-status-error',
  anchoring: 'bg-status-info',
  unanchored: 'bg-status-info',
  unrecorded: 'bg-status-neutral',
};

/** Where a transaction can be looked up, by the chain it was sent to; a local chain has none. */
const EXPLORERS: Record<number, string> = {
  1: 'https://etherscan.io/tx/',
  11155111: 'https://sepolia.etherscan.io/tx/',
  17000: 'https://holesky.etherscan.io/tx/',
};

function stateOf(integrity: Integrity): IntegrityState {
  if (integrity.scanIntact === null) {
    return 'unrecorded';
  }
  if (!integrity.scanIntact) {
    return 'altered';
  }
  if (!integrity.anchoring) {
    return 'unanchored';
  }
  if (integrity.anchorVerified === null) {
    return 'anchoring';
  }
  return integrity.anchorVerified ? 'verified' : 'contradicted';
}

/** Whether a field sheet's scan is still the one submitted, and whether the blockchain vouches for it. */
@Component({
  selector: 'app-scan-integrity',
  imports: [DatePipe, TranslocoPipe],
  host: { class: 'flex flex-col items-end gap-2xs text-right' },
  template: `
    @if (integrity.error()) {
      <p class="text-caption text-status-error-text">{{ 'scanIntegrity.failed' | transloco }}</p>
    } @else if (integrity.value(); as checked) {
      <p role="status" class="inline-flex items-center gap-xs rounded-full px-sm py-2xs text-label-sm whitespace-nowrap" [class]="tone()">
        <span class="size-1.5 rounded-full" [class]="dot()" aria-hidden="true"></span>
        {{ 'scanIntegrity.states.' + state() | transloco }}
      </p>
      @if (checked.anchoring; as anchoring) {
        <p class="text-caption text-text-secondary">
          @if (anchoring.blockNumber !== null) {
            {{ 'scanIntegrity.mined' | transloco: { block: anchoring.blockNumber, date: (anchoring.minedAt | date: 'yyyy-MM-dd HH:mm') } }}
          }
          @if (explorer(); as url) {
            <a class="text-text-link hover:text-text-link-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus" target="_blank" rel="noopener" [href]="url">
              {{ 'scanIntegrity.transaction' | transloco }}
            </a>
          } @else {
            <span class="font-mono" [title]="anchoring.transactionHash">{{ anchoring.transactionHash.slice(0, 10) }}…</span>
          }
        </p>
      }
    } @else {
      <p class="text-caption text-text-secondary" role="status">{{ 'scanIntegrity.checking' | transloco }}</p>
    }
  `,
})
export class ScanIntegrity {
  private readonly fieldSheetsApi = inject(FieldSheetsApi);

  readonly fieldSheetId = input.required<string>();

  protected readonly integrity = rxResource({
    params: () => this.fieldSheetId(),
    stream: ({ params: id }) => this.fieldSheetsApi.integrity(id),
  });

  protected readonly state = computed(() => (this.integrity.hasValue() ? stateOf(this.integrity.value()) : 'unrecorded'));
  protected readonly tone = computed(() => TONES[this.state()]);
  protected readonly dot = computed(() => DOTS[this.state()]);
  protected readonly explorer = computed(() => {
    const anchoring = this.integrity.hasValue() ? this.integrity.value().anchoring : null;
    const base = anchoring ? EXPLORERS[anchoring.chainId] : undefined;
    return base ? base + anchoring!.transactionHash : null;
  });
}
