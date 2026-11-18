import type { Vec2 } from '../engine/types';

/** Camera coordinates describe the world point at the viewport center. */
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  width = 1;
  height = 1;

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
  }

  fit(worldWidth: number, worldHeight: number): void {
    this.x = worldWidth / 2;
    this.y = worldHeight / 2;
    const padding = Math.min(42, this.width * 0.055, this.height * 0.055);
    this.zoom = Math.max(0.025, Math.min(6,
      (this.width - padding * 2) / Math.max(1, worldWidth),
      (this.height - padding * 2) / Math.max(1, worldHeight),
    ));
  }

  screenToWorld(x: number, y: number): Vec2 {
    return { x: this.x + (x - this.width / 2) / this.zoom, y: this.y + (y - this.height / 2) / this.zoom };
  }

  worldToScreen(x: number, y: number): Vec2 {
    return { x: (x - this.x) * this.zoom + this.width / 2, y: (y - this.y) * this.zoom + this.height / 2 };
  }

  pan(dx: number, dy: number): void {
    this.x -= dx / this.zoom;
    this.y -= dy / this.zoom;
  }

  zoomAt(factor: number, screenX: number, screenY: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    const before = this.screenToWorld(screenX, screenY);
    this.zoom = Math.max(0.025, Math.min(6, this.zoom * factor));
    const after = this.screenToWorld(screenX, screenY);
    this.x += before.x - after.x;
    this.y += before.y - after.y;
  }
}
