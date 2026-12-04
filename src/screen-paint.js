import * as THREE from 'three';

export function lcdPaintBounds(screens, camera, width, height) {
  const bounds = new THREE.Box2(), point = new THREE.Vector3();
  for (const screen of screens) {
    screen.geometry.computeBoundingBox();
    const box = screen.geometry.boundingBox;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        point.set(x, y, z).applyMatrix4(screen.matrixWorld).project(camera);
        if (point.z < -1 || point.z > 1) return null;
        bounds.expandByPoint(new THREE.Vector2((point.x + 1) * width / 2, (point.y + 1) * height / 2));
      }
    }
  }
  if (bounds.isEmpty()) return null;
  const left = Math.max(0, Math.floor(bounds.min.x) - 2);
  const bottom = Math.max(0, Math.floor(bounds.min.y) - 2);
  const right = Math.min(width, Math.ceil(bounds.max.x) + 2);
  const top = Math.min(height, Math.ceil(bounds.max.y) + 2);
  return right > left && top > bottom ? { x: left, y: bottom, width: right - left, height: top - bottom } : null;
}
