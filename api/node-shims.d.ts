// Minimal Node runtime declarations for serverless functions. The app does not
// install @types/node (api/dispatch.ts declares `process` locally for the same
// reason), so only the pieces the functions actually use are declared.
declare module 'node:crypto' {
  export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
}
