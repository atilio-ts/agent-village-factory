import { expect, test } from 'bun:test';
import { fitZoom, zoomAroundPointer } from './cameraZoom';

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

const view = { width: 1360, height: 688 };

test('a window that almost fits the village opens at the sharp zoom', () => {
  expect(fitZoom({ width: 1926, height: 974 }, view, 1.416)).toBe(1.416);
  expect(fitZoom({ width: 2050, height: 1040 }, view, 1.416)).toBe(1.416);
  expect(fitZoom({ width: 3852, height: 1948 }, view, 1.416)).toBe(2.832);
});

test('any other window shows the whole village', () => {
  expect(fitZoom({ width: 1360, height: 900 }, view, 1.416)).toBe(1);
  expect(fitZoom({ width: 1830, height: 1000 }, view, 1.416)).toBeCloseTo(1830 / 1360);
  expect(fitZoom({ width: 390, height: 844 }, view, 1.416)).toBeCloseTo(390 / 1360);
  expect(fitZoom({ width: 2720, height: 2000 }, view, 1.416)).toBe(2);
});
