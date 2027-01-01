// Phone notifications exist only in the Android app (ADR 0017). Metro picks push.native.ts
// there; this is what the web build and the type checker see.
export const canPush: boolean = false;

export async function isPushOn(): Promise<boolean> {
  return false;
}

// Returns what went wrong, or null.
export async function enablePush(): Promise<string | null> {
  return 'Phone notifications work only in the Android app.';
}

export async function disablePush(): Promise<string | null> {
  return null;
}
