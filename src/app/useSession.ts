import { useSyncExternalStore } from 'react';
import { HumSession, type SessionState } from './session';

/** One session per page. */
export const session = new HumSession();

export function useSession(): SessionState {
  return useSyncExternalStore(session.subscribe, session.getState);
}

// test hook for scripts/e2e.mjs (only when the page is opened with ?e2e)
if (new URLSearchParams(location.search).has('e2e')) (window as unknown as { __hum: HumSession }).__hum = session;
