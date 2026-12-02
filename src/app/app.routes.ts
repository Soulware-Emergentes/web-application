import { Routes } from '@angular/router';
import { home } from './identity/home';
import { identityGuard } from './identity/identity.guard';

export const routes: Routes = [
  {
    path: 'welcome',
    canActivate: [identityGuard({ whenSignedIn: 'leave' })],
    loadComponent: () => import('./identity/welcome').then((m) => m.Welcome),
  },
  {
    path: 'signing-in',
    loadComponent: () => import('./identity/signing-in').then((m) => m.SigningIn),
  },
  {
    path: 'signing-out',
    loadComponent: () => import('./identity/signing-out').then((m) => m.SigningOut),
  },
  {
    path: 'sign-in-failed',
    loadComponent: () => import('./identity/sign-in-failed').then((m) => m.SignInFailed),
  },
  {
    path: '',
    canActivate: [identityGuard({ whenSignedIn: 'pass' })],
    loadComponent: () => import('./shell/shell').then((m) => m.Shell),
    children: [
      { path: '', pathMatch: 'full', redirectTo: home },
      {
        path: 'map',
        loadComponent: () => import('./plots/plot-map').then((m) => m.PlotMap),
      },
      {
        path: 'follow-ups',
        loadComponent: () => import('./field-sheets/follow-ups').then((m) => m.FollowUps),
      },
      {
        path: 'field-sheets',
        loadComponent: () => import('./field-sheets/field-sheets').then((m) => m.FieldSheets),
      },
      {
        path: 'field-sheets/upload',
        loadComponent: () => import('./field-sheets/upload-field-sheet').then((m) => m.UploadFieldSheet),
      },
      {
        path: 'field-sheets/:id',
        loadComponent: () => import('./field-sheets/field-sheet-review').then((m) => m.FieldSheetReview),
      },
      {
        path: 'session',
        loadComponent: () => import('./token-details/token-details').then((m) => m.TokenDetails),
      },
    ],
  },
];
