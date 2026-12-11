export const COMPUTER_PRESENTATION_DELAY_MS = 1000;

/** Delay only presentation; callers start the engine search before scheduling this timer. */
export function scheduleComputerMovePresentation(
  commit: () => void,
  stillCurrent: () => boolean,
  delayMs = COMPUTER_PRESENTATION_DELAY_MS,
): () => void {
  let active = true;
  const timer = setTimeout(() => {
    if (!active) return;
    active = false;
    if (stillCurrent()) commit();
  }, delayMs);
  return () => {
    active = false;
    clearTimeout(timer);
  };
}
