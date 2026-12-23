import { describe, expect, test } from 'bun:test';
import { worldToViewport } from './tooltipAnchor';

describe('worldToViewport', () => {
  test('zoom only, canvas at the origin with DPR 1', () => {
    expect(worldToViewport({ x: 100, y: 50 }, { x: 0, y: 0 }, 2, { left: 0, top: 0, width: 800 }, 800)).toEqual({ x: 200, y: 100 });
  });

  test('DPR 2 halves backing-store pixels back to CSS pixels', () => {
    expect(worldToViewport({ x: 100, y: 50 }, { x: 0, y: 0 }, 4, { left: 0, top: 0, width: 800 }, 1600)).toEqual({ x: 200, y: 100 });
  });

  test('camera scroll and canvas offset both shift the point', () => {
    expect(worldToViewport({ x: 100, y: 50 }, { x: 40, y: 10 }, 2, { left: 30, top: 20, width: 800 }, 800)).toEqual({ x: 150, y: 100 });
  });
});
