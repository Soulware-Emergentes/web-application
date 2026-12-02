import { Component, computed, input, output } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ReadingStatus } from './field-sheets-api';

/**
 * The button behind a field sheet's AI summary, worded for where the summary stands: generate it,
 * wait while it is generated, apply it to the form, or retry it. Disabled while it is generated.
 */
@Component({
  selector: 'app-ai-summary-button',
  imports: [TranslocoPipe],
  host: { class: 'inline-flex' },
  template: `
    <button
      type="button"
      class="ai-button"
      [class.ai-button--busy]="isBusy()"
      [disabled]="isBusy()"
      [attr.aria-busy]="isBusy()"
      (click)="pressed.emit()"
    >
      <svg class="ai-button__sparkle" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2.5c.5 4.6 2.4 6.5 7 7-4.6.5-6.5 2.4-7 7-.5-4.6-2.4-6.5-7-7 4.6-.5 6.5-2.4 7-7z" />
        <path class="ai-button__sparkle-small" d="M19 14.5c.25 2 1 2.75 3 3-2 .25-2.75 1-3 3-.25-2-1-2.75-3-3 2-.25 2.75-1 3-3z" />
      </svg>
      <span>{{ 'fieldSheetReview.aiSummary.' + status() | transloco }}</span>
    </button>
  `,
  styles: `
    .ai-button {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: var(--spacing-sm);
      height: 2.5rem;
      padding: 0 var(--spacing-lg);
      overflow: hidden;
      border-radius: 9999px;
      color: var(--color-text-on-primary);
      font: inherit;
      font-weight: 600;
      font-size: 0.875rem;
      letter-spacing: 0.01em;
      background: linear-gradient(120deg, var(--color-teal-500), var(--color-teal-700) 45%, var(--color-navy-600));
      box-shadow: var(--shadow-sm), inset 0 1px 0 0 #ffffff33;
      transition: box-shadow 200ms ease, transform 200ms ease, filter 200ms ease;
      cursor: pointer;
    }

    .ai-button:hover:not(:disabled) {
      box-shadow: 0 0 0 1px var(--color-teal-300), 0 6px 20px -4px var(--color-teal-400), inset 0 1px 0 0 #ffffff33;
      transform: translateY(-1px);
    }

    .ai-button:active:not(:disabled) {
      transform: translateY(0);
      filter: brightness(0.95);
    }

    .ai-button:focus-visible {
      outline: 2px solid var(--color-border-focus);
      outline-offset: 2px;
    }

    .ai-button:disabled {
      cursor: progress;
    }

    .ai-button__sparkle {
      width: 1.125rem;
      height: 1.125rem;
      fill: var(--color-leaf-200);
      filter: drop-shadow(0 0 4px #bee08f99);
    }

    .ai-button__sparkle-small {
      fill: var(--color-gray-0);
    }

    @media (prefers-reduced-motion: no-preference) {
      .ai-button:hover:not(:disabled) .ai-button__sparkle {
        transform: rotate(18deg) scale(1.1);
        transition: transform 300ms ease;
      }

      .ai-button--busy::after {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(100deg, transparent 20%, #ffffff40 50%, transparent 80%);
        transform: translateX(-100%);
        animation: ai-button-sweep 1.6s ease-in-out infinite;
      }

      .ai-button--busy .ai-button__sparkle {
        animation: ai-button-twinkle 1.6s ease-in-out infinite;
      }
    }

    @keyframes ai-button-sweep {
      to {
        transform: translateX(100%);
      }
    }

    @keyframes ai-button-twinkle {
      50% {
        opacity: 0.55;
        transform: scale(0.85);
      }
    }
  `,
})
export class AiSummaryButton {
  readonly status = input.required<ReadingStatus>();
  readonly pressed = output<void>();

  protected readonly isBusy = computed(() => this.status() === 'STARTED');
}
