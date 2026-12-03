import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Roles } from './roles';

/** Lets only a field agent through; anyone else goes to the field sheets. */
export const fieldAgentGuard: CanActivateFn = () =>
  inject(Roles).active() === 'field-agent' || inject(Router).parseUrl('/field-sheets');
