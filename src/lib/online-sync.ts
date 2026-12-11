/** Reject responses that would roll a live game backwards. Sequence numbers are
 * assigned when a request starts; ply counts take precedence because an older
 * request may nevertheless have read a newer database snapshot. */
export function acceptGameSnapshot(
  previous: { moves: readonly string[]; status: string; sequence: number } | null,
  next: { moves: readonly string[]; status: string; sequence: number },
): boolean {
  if (!previous) return true;
  if (next.moves.length < previous.moves.length) return false;
  if (previous.status === "finished" && next.status !== "finished") return false;
  if (next.moves.length === previous.moves.length && next.sequence < previous.sequence) return false;
  return true;
}
