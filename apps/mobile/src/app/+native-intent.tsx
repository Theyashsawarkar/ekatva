/**
 * Links that open the app (ekatva://agents, a scanned ekatva://pair). On a
 * cold start the app is still loading: every guarded screen redirects to "/",
 * and the link sent it back, forever (the JS thread at 100%, a black screen;
 * 2026-11-30). So a cold start always begins at the gate, which decides:
 * setup, unlock, or in. A link while the app runs goes where it says.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  return initial ? "/" : path;
}
