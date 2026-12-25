const FIRST_DELAY = 2_000;
const MAX_DELAY = 15_000;
/** Nobody is looking, and coming back to the tab reconnects at once anyway. */
const MAX_DELAY_HIDDEN = 5 * 60_000;

/**
 * How long to wait before reconnect attempt number `attempt` (from 0). Randomised to 50-150%, so that clients cut off
 * together, as after a deploy, don't all come back together. `random` is in [0, 1).
 */
export const reconnectDelay = (attempt: number, hidden: boolean, random: number): number =>
  Math.min(FIRST_DELAY * 2 ** attempt, hidden ? MAX_DELAY_HIDDEN : MAX_DELAY) * (0.5 + random);

/** The first attempt that waits the full visible-tab maximum: by now it looks like more than a hiccup. */
export const FIRST_SLOW_ATTEMPT = Math.ceil(Math.log2(MAX_DELAY / FIRST_DELAY));
