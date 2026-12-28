/** Hero id per spot of one building, in spot order; a hole is a spot freed by a hero that left. */
export type Spots = Array<string | undefined>;

/** First hole from `firstOpen` on, so a hero that leaves never makes the others shuffle along. */
export function takeSpot(slots: Spots, heroId: string, firstOpen: number): void {
  if (slots.includes(heroId)) return;
  for (let i = firstOpen; i < slots.length; i++) {
    if (slots[i] === undefined) {
      slots[i] = heroId;
      return;
    }
  }
  while (slots.length < firstOpen) slots.push(undefined);
  slots.push(heroId);
}

/** Free the hero's spot; a reserved spot (below `reserved`) goes to the first eligible hero waiting past them. */
export function freeSpot(slots: Spots, heroId: string, reserved: number, eligible: (id: string) => boolean): void {
  const idx = slots.indexOf(heroId);
  if (idx === -1) return;
  slots[idx] = undefined;
  if (idx < reserved) {
    const waiting = slots.findIndex((id, i) => i >= reserved && id !== undefined && eligible(id));
    if (waiting !== -1) {
      slots[idx] = slots[waiting];
      slots[waiting] = undefined;
    }
  }
  while (slots.length > 0 && slots[slots.length - 1] === undefined) slots.pop();
}

/** Move heroes waiting past `cap` into the holes between `from` and `cap`, in spot order. */
export function promoteWaiting(slots: Spots, from: number, cap: number): void {
  for (let i = from; i < Math.min(cap, slots.length); i++) {
    if (slots[i] !== undefined) continue;
    const waiting = slots.findIndex((id, j) => j >= cap && id !== undefined);
    if (waiting === -1) break;
    slots[i] = slots[waiting];
    slots[waiting] = undefined;
  }
  while (slots.length > 0 && slots[slots.length - 1] === undefined) slots.pop();
}

/** Spots drawn at a building: the reserved ones plus at most `max` more, never past the spots it has. */
export function shownSpots(reserved: number, spotCount: number, max: number): number {
  return Math.min(reserved + max, spotCount);
}

/** A hero placed past the shown spots waits inside its building. */
export function waitsInside(slots: Spots, heroId: string, shown: number): boolean {
  return slots.indexOf(heroId) >= shown;
}

/** For the hero on spot `index`: whether it waits inside, stays out of sight there, or comes out to its spot. */
export function spotPlacement(index: number, shown: number, hidden: boolean): { inside: boolean; staysHidden: boolean; comesOut: boolean } {
  const inside = index >= shown;
  return { inside, staysHidden: inside && hidden, comesOut: !inside && hidden };
}
