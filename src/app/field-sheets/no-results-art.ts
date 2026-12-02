import { Component } from '@angular/core';

/**
 * The picture a list shows when its filters match nothing: a field sheet on a clipboard under a
 * magnifying glass that finds nothing. Drawn in the app's own colours, so it follows the theme.
 */
@Component({
  selector: 'app-no-results-art',
  host: { class: 'block', 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 240 170" fill="none" class="h-full w-full">
      <ellipse cx="120" cy="92" rx="104" ry="66" fill="var(--color-brand-primary-subtle)" />
      <circle cx="34" cy="38" r="5" fill="var(--color-teal-100)" />
      <circle cx="212" cy="46" r="3.5" fill="var(--color-teal-100)" />
      <circle cx="200" cy="142" r="6" fill="var(--color-teal-100)" />

      <g transform="rotate(-6 104 92)">
        <rect x="62" y="34" width="84" height="108" rx="8" fill="var(--color-bg-surface)" stroke="var(--color-border-strong)" stroke-width="2" />
        <rect x="86" y="27" width="36" height="14" rx="4" fill="var(--color-brand-primary)" />
        <rect x="76" y="56" width="38" height="6" rx="3" fill="var(--color-border-strong)" />
        <rect x="76" y="70" width="56" height="5" rx="2.5" fill="var(--color-border-default)" />
        <rect x="76" y="81" width="48" height="5" rx="2.5" fill="var(--color-border-default)" />
        <rect x="76" y="92" width="52" height="5" rx="2.5" fill="var(--color-border-default)" />
        <path d="M76 120 L88 110 L98 116 L112 104 L130 116" stroke="var(--color-teal-100)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M118 104c0-5 4-9 9-9s9 4 9 9c0 7-9 15-9 15s-9-8-9-15z" fill="var(--color-brand-primary)" />
        <circle cx="127" cy="104" r="3.2" fill="var(--color-bg-surface)" />
      </g>

      <circle cx="160" cy="110" r="26" fill="var(--color-bg-surface)" fill-opacity="0.85" stroke="var(--color-brand-primary)" stroke-width="6" />
      <path d="M179 129L198 148" stroke="var(--color-brand-primary)" stroke-width="9" stroke-linecap="round" />
      <path d="M152 102L168 118M168 102L152 118" stroke="var(--color-status-warning)" stroke-width="4" stroke-linecap="round" />
    </svg>
  `,
})
export class NoResultsArt {}
