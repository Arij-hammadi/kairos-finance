import { Pipe, type PipeTransform } from '@angular/core';

/** Dinars with their 3 millime digits, the way amounts are written in Tunisia. */
const FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

/**
 * Integer millimes → "6,779.900 TND" (1 TND = 1000 millimes), or "•••" when masked.
 * Masking is a privacy screen for an untrusted session (shoulder surfing, R1); the API's
 * real protections are step-up for sensitive actions and session revocation (ADR 0026).
 */
@Pipe({ name: 'tnd' })
export class TndPipe implements PipeTransform {
  transform(minor: number | null | undefined, masked = false): string {
    if (minor === null || minor === undefined) return '—';
    return masked ? '•••' : `${FORMAT.format(minor / 1000)} TND`;
  }
}
