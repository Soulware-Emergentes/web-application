import { Dialog } from '@angular/cdk/dialog';
import { BreakpointObserver } from '@angular/cdk/layout';
import { NgOptimizedImage } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { filter, map } from 'rxjs';
import { Roles } from '../identity/roles';
import { Session } from '../identity/session';
import { SessionEndedDialog } from '../identity/session-ended-dialog';
import { SessionEndingNotice } from '../identity/session-ending-notice';
import { AccountPanel } from './account-panel';
import { Sidebar } from './sidebar';

/** Below Tailwind's md breakpoint. */
const MOBILE_QUERY = '(max-width: 47.98rem)';

/** Where a signed-in person works: a sidebar to move between views, and the view. It warns them before their session ends, and tells them when it has. */
@Component({
  selector: 'app-shell',
  imports: [AccountPanel, NgOptimizedImage, RouterLink, RouterLinkActive, RouterOutlet, SessionEndingNotice, TranslocoPipe],
  host: { class: 'flex h-dvh flex-col md:flex-row', '(document:keydown.escape)': 'closeDrawer()' },
  template: `
    @let isMobile = mobile();
    @let open = isMobile || sidebar.isOpen();

    <header class="flex h-14 shrink-0 items-center justify-between bg-bg-inverse px-md md:hidden">
      <span class="flex items-center gap-sm">
        <span class="grid size-9 place-items-center rounded-md bg-bg-surface">
          <img ngSrc="/images/sgt-icon-centered.svg" width="28" height="28" alt="" />
        </span>
        <span class="text-h4 text-text-on-inverse">SGT</span>
      </span>
      <button
        type="button"
        class="grid size-11 place-items-center rounded-md text-text-on-inverse hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
        aria-controls="sidebar"
        [attr.aria-expanded]="drawerOpen()"
        [attr.aria-label]="'shell.openNavigation' | transloco"
        (click)="drawerOpen.set(true)"
      >
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
    </header>

    @if (isMobile && drawerOpen()) {
      <div class="fixed inset-0 z-40 bg-overlay-scrim" aria-hidden="true" (click)="closeDrawer()"></div>
    }

    <nav
      id="sidebar"
      class="flex shrink-0 flex-col bg-bg-inverse"
      [class]="isMobile ? mobileNav() : 'transition-[width] duration-200 ' + (open ? 'w-64' : 'w-17')"
      [attr.aria-label]="'shell.navigation' | transloco"
    >
      <div class="flex min-h-0 flex-1 flex-col gap-xl overflow-y-auto px-md py-lg">
        <div class="flex items-center gap-md" [class.px-sm]="open">
          <span class="grid size-11 shrink-0 place-items-center rounded-md bg-bg-surface">
            <img ngSrc="/images/sgt-icon-centered.svg" width="36" height="36" alt="" />
          </span>
          <span class="text-h4 text-text-on-inverse" [class.sr-only]="!open">SGT</span>
          @if (isMobile) {
            <button
              type="button"
              class="ml-auto grid size-11 place-items-center rounded-md text-text-on-inverse hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
              [attr.aria-label]="'shell.closeNavigation' | transloco"
              (click)="closeDrawer()"
            >
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          }
        </div>

        <div class="flex flex-col gap-sm">
          @for (view of views(); track view.path) {
            <a
              class="group relative flex items-center gap-md rounded-md px-md py-md text-label-md text-text-on-inverse hover:bg-navy-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border-focus"
              [routerLink]="view.path"
              routerLinkActive="bg-brand-primary hover:bg-brand-primary-hover"
              ariaCurrentWhenActive="page"
            >
              <img class="shrink-0" [ngSrc]="view.icon" width="20" height="20" alt="" />
              <span class="whitespace-nowrap" [class.sr-only]="!open">{{ view.label | transloco }}</span>
              @if (!open) {
                <span
                  aria-hidden="true"
                  class="pointer-events-none absolute top-1/2 left-full z-10 ml-sm -translate-y-1/2 rounded-md bg-bg-inverse px-sm py-xs text-label-sm whitespace-nowrap text-text-on-inverse opacity-0 shadow-md transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  {{ view.label | transloco }}
                </span>
              }
            </a>
          }
        </div>
      </div>

      <app-account-panel [open]="open" />

      <button
        type="button"
        class="hidden h-14 shrink-0 items-center gap-md bg-brand-primary md:flex text-label-md text-text-on-primary hover:bg-brand-primary-hover active:bg-brand-primary-pressed focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-border-focus"
        [class]="open ? 'justify-between px-xl' : 'justify-center'"
        aria-controls="sidebar"
        [attr.aria-expanded]="open"
        [attr.aria-label]="open ? null : ('shell.expandNavigation' | transloco)"
        (click)="sidebar.toggle()"
      >
        @if (open) {
          <span class="whitespace-nowrap">{{ 'shell.collapseNavigation' | transloco }}</span>
        }
        <img class="shrink-0" ngSrc="/icons/collapse.svg" width="28" height="28" alt="" [class.rotate-180]="!open" />
      </button>
    </nav>

    <div class="min-w-0 flex-1 overflow-auto">
      <router-outlet />
    </div>
    <app-session-ending-notice />
  `,
})
export class Shell {
  protected readonly sidebar = inject(Sidebar);

  /** Below the md breakpoint the sidebar is a drawer, opened from a top bar, over the view. */
  protected readonly mobile = toSignal(
    inject(BreakpointObserver).observe(MOBILE_QUERY).pipe(map((state) => state.matches)),
    { initialValue: false },
  );
  protected readonly drawerOpen = signal(false);
  protected readonly mobileNav = computed(
    () =>
      'fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shadow-lg transition-transform duration-200 ' +
      (this.drawerOpen() ? 'translate-x-0' : '-translate-x-full invisible'),
  );

  protected closeDrawer(): void {
    this.drawerOpen.set(false);
  }

  private readonly closesOnNavigation = inject(Router)
    .events.pipe(filter((event) => event instanceof NavigationEnd), takeUntilDestroyed())
    .subscribe(() => this.closeDrawer());
  private readonly dialog = inject(Dialog);
  private readonly session = inject(Session);

  constructor() {
    // Over whatever is open, and for good: nothing works again until the person signs in.
    effect(() => {
      if (this.session.ended()) {
        this.dialog.open(SessionEndedDialog, {
          ariaLabelledBy: SessionEndedDialog.titleId,
          backdropClass: 'bg-overlay-scrim',
          disableClose: true,
        });
      }
    });
  }

  private readonly roles = inject(Roles);

  /**
   * The views the person can move between; a field agent also has the plot map and the follow-up visits
   * they hand field sheets in for, and an assistant every follow-up visit in POI.
   */
  protected readonly views = computed(() => [
    ...(this.roles.active() === 'field-agent'
      ? [{ path: '/map', label: 'shell.map', icon: '/icons/map.svg' }]
      : []),
    ...(['field-agent', 'general-management-assistant'].includes(this.roles.active() ?? '')
      ? [{ path: '/follow-ups', label: 'shell.followUps', icon: '/icons/follow-ups.svg' }]
      : []),
    { path: '/field-sheets', label: 'shell.fieldSheets', icon: '/icons/field-sheets.svg' },
  ]);
}
