import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { LANGUAGES, Language, LanguageCode } from '../i18n/language';
import { Roles } from '../identity/roles';
import { Session } from '../identity/session';

/** The roles staff grants in sgt, each translated under roles.<code>; any other shows as its code. */
const KNOWN_ROLES = ['field-agent', 'general-management-assistant'];

/** How each language names itself, so it reads right whatever language the app is in. */
const LANGUAGE_NAMES: Record<LanguageCode, string> = { en: 'English', es: 'Español' };

/**
 * The signed-in person at the foot of the sidebar: who they are, the language the app shows, and
 * signing out. Collapsed, only their initials and the two actions show.
 */
@Component({
  selector: 'app-account-panel',
  imports: [NgTemplateOutlet, TranslocoPipe],
  host: { class: 'flex flex-col gap-sm border-t border-navy-800 px-md py-md' },
  template: `
    @let isOpen = open();
    <div class="flex items-center gap-md" [class.justify-center]="!isOpen" [class.px-sm]="isOpen">
      <span
        class="grid size-9 shrink-0 place-items-center rounded-full bg-brand-primary text-label-sm text-text-on-primary"
        [attr.aria-hidden]="isOpen ? 'true' : null"
        [attr.title]="isOpen ? null : name()"
      >
        {{ initials() }}
      </span>
      @if (isOpen) {
        <span class="flex min-w-0 flex-col">
          <span class="truncate text-label-md text-text-on-inverse">{{ name() }}</span>
          @if (role(); as code) {
            <span class="truncate text-caption text-text-on-inverse opacity-70">
              {{ knownRoles.includes(code) ? ('roles.' + code | transloco) : code }}
            </span>
          }
        </span>
        <ng-container *ngTemplateOutlet="signOutButton" />
      }
    </div>

    @if (isOpen) {
      <div role="group" class="grid grid-cols-2 gap-2xs rounded-md bg-navy-800 p-2xs" [attr.aria-label]="'account.language' | transloco">
        @for (code of languages; track code) {
          <button
            type="button"
            class="h-9 rounded-sm text-label-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
            [class]="code === language.current() ? 'bg-bg-surface text-text-primary' : 'text-text-on-inverse hover:bg-navy-700'"
            [attr.lang]="code"
            [attr.aria-pressed]="code === language.current()"
            (click)="language.use(code)"
          >
            {{ names[code] }}
          </button>
        }
      </div>
    } @else {
      <button
        type="button"
        class="mx-auto grid size-9 place-items-center rounded-md text-label-sm uppercase text-text-on-inverse hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
        [attr.aria-label]="'account.switchLanguage' | transloco: { language: names[next()] }"
        (click)="language.use(next())"
      >
        {{ language.current() }}
      </button>
    }

    <ng-template #signOutButton>
      <button
        type="button"
        class="ml-auto grid size-8 shrink-0 place-items-center rounded-md text-text-on-inverse opacity-70 hover:bg-navy-800 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
        [attr.aria-label]="'account.signOut' | transloco"
        [title]="'account.signOut' | transloco"
        (click)="signOut()"
      >
        <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 3H4.5A1.5 1.5 0 0 0 3 4.5v11A1.5 1.5 0 0 0 4.5 17H8" />
          <path d="M13 6l4 4-4 4M17 10H8" />
        </svg>
      </button>
    </ng-template>
  `,
})
export class AccountPanel {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  protected readonly language = inject(Language);

  /** Whether the sidebar is expanded. */
  readonly open = input.required<boolean>();

  protected readonly languages = LANGUAGES;
  protected readonly names = LANGUAGE_NAMES;

  protected readonly name = computed(() => text(this.session.idTokenClaims()?.['name']) ?? '');
  /** The role the person acts as, translated when it is one this app knows. */
  protected readonly role = inject(Roles).active;
  protected readonly knownRoles = KNOWN_ROLES;
  protected readonly initials = computed(() =>
    this.name()
      .split(/\s+/)
      .filter((word) => word !== '')
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join(''),
  );
  /** The language a single press switches to while the sidebar is collapsed. */
  protected readonly next = computed(
    () => LANGUAGES[(LANGUAGES.indexOf(this.language.current()) + 1) % LANGUAGES.length],
  );

  protected signOut(): void {
    void this.router.navigateByUrl('/signing-out');
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}
