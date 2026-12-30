/**
 * Leftover taps. A new screen can open under a finger: the second half of a double tap, or an order given just as
 * a ship sinks. Whatever such a tap lands on was not chosen, so a screen that spends gold, sails on or ends
 * something calls this when it opens. A moment later the captain has seen it and every tap counts.
 */
export const LEFTOVER_MS = 700;
export function ignoreLeftovers(screen: EventTarget) {
  const opened = performance.now();
  screen.addEventListener('click', event => { if (event.timeStamp - opened < LEFTOVER_MS) { event.preventDefault(); event.stopImmediatePropagation(); } }, true);
}
