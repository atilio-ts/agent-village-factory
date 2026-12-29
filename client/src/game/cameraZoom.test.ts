import { expect, test } from 'bun:test';
import { zoomAroundPointer } from './cameraZoom';

test('zooming keeps the world point under the pointer', () => {
  const cam = { zoom: 1, width: 1000, height: 600, scrollX: 40, scrollY: -20, setZoom(z: number) { this.zoom = z; } };
  const worldAt = (sx: number, sy: number) => [
    cam.scrollX + cam.width / 2 + (sx - cam.width / 2) / cam.zoom,
    cam.scrollY + cam.height / 2 + (sy - cam.height / 2) / cam.zoom,
  ];
  const before = worldAt(200, 500);
  zoomAroundPointer(cam, 200, 500, 4);
  expect(cam.zoom).toBe(4);
  const after = worldAt(200, 500);
  expect(after[0]).toBeCloseTo(before[0]!);
  expect(after[1]).toBeCloseTo(before[1]!);
});

test('zooming to the current zoom leaves the camera still', () => {
  const cam = { zoom: 2, width: 1000, height: 600, scrollX: 40, scrollY: -20, setZoom(z: number) { this.zoom = z; } };
  zoomAroundPointer(cam, 200, 500, 2);
  expect([cam.zoom, cam.scrollX, cam.scrollY]).toEqual([2, 40, -20]);
});
