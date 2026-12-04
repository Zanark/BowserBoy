import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { lcdPaintBounds } from '../../src/screen-paint.js';

function fixture() {
  const camera = new THREE.PerspectiveCamera(45, 1.5, .1, 100);
  camera.position.z = 5;
  camera.updateMatrixWorld(true);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 1, 8, 8));
  screen.rotation.y = .3;
  screen.updateMatrixWorld(true);
  return { camera, screen };
}

test('LCD scissor contains every projected curved screen vertex with a conservative pixel border', () => {
  const { camera, screen } = fixture();
  const positions = screen.geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) positions.setZ(i, .15 * Math.cos(positions.getX(i)));
  const bounds = lcdPaintBounds([screen], camera, 900, 600);
  assert.ok(bounds.width < 900 && bounds.height < 600);
  for (let i = 0; i < positions.count; i++) {
    const point = new THREE.Vector3().fromBufferAttribute(positions, i).applyMatrix4(screen.matrixWorld).project(camera);
    const x = (point.x + 1) * 450, y = (point.y + 1) * 300;
    assert.ok(x >= bounds.x + 1 && x <= bounds.x + bounds.width - 1);
    assert.ok(y >= bounds.y + 1 && y <= bounds.y + bounds.height - 1);
  }
});

test('two LCDs share a clipped viewport rectangle without losing either projected screen', () => {
  const { camera, screen } = fixture();
  const other = screen.clone();
  screen.position.x = -3; screen.updateMatrixWorld(true);
  other.position.x = 1; other.position.y = 1; other.updateMatrixWorld(true);
  const bounds = lcdPaintBounds([screen, other], camera, 900, 600);
  const right = lcdPaintBounds([other], camera, 900, 600);
  assert.equal(bounds.x, 0);
  assert.ok(bounds.x + bounds.width >= right.x + right.width);
  assert.ok(bounds.y <= right.y && bounds.y + bounds.height >= right.y + right.height);
});

test('empty, offscreen and near-plane-crossing LCD bounds require a full paint', () => {
  const { camera, screen } = fixture();
  assert.equal(lcdPaintBounds([], camera, 900, 600), null);
  screen.position.x = 100; screen.updateMatrixWorld(true);
  assert.equal(lcdPaintBounds([screen], camera, 900, 600), null);
  screen.position.set(0, 0, 5); screen.updateMatrixWorld(true);
  assert.equal(lcdPaintBounds([screen], camera, 900, 600), null);
});
