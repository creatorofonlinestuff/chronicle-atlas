import { clsx, type ClassValue } from 'clsx';

/**
 * Join class names. The atlas styles itself with a hand-written stylesheet
 * rather than Tailwind utilities, so no conflicting-utility merge is needed.
 */
export function cn(...inputs: ClassValue[]): string {
  return clsx(inputs);
}
