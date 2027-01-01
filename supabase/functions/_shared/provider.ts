// #204: the LLM provider's rate limit is shared by all students. It is not a failed generation:
// functions answer ProviderBusy and give the student's daily allowance back.
// No Deno/Node APIs, so this runs under `node --test`.

export const BUSY: unique symbol = Symbol('provider busy');
export const PROVIDER_BUSY = 'ProviderBusy';

// True for a rate-limit answer. Logs the status only, never the request.
export function rateLimited(res: { status: number }): boolean {
  if (res.status !== 429) return false;
  console.error('llm refused', res.status);
  return true;
}
