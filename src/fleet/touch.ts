import type { ShipId } from '../boarding';
import type { Point } from '../horizon/camera';
import type { Pose } from './people';

/**
 * Use the picture under the thumb at first contact. The centre of a drawing is above its boots.
 * A round-ended area includes the hat, hands and boots even at the smallest deck scale.
 * When two pirates really are on top of each other, let the captain choose by name.
 */
export function crewAt(poses: readonly Pose[], ship: ShipId, at: Point, scale: number): string[] {
  const hits: { id: string; distance: number }[] = [];
  for (const q of poses) {
    if (q.faction !== 'player' || q.ship !== ship || q.action === 'cross') continue;
    const down = q.action === 'down';
    const dx = (at.x - q.x + (down ? q.facing * 68 : 0)) * scale, dy = (at.y - q.y + (down ? 22 : 76)) * scale;
    const radius = Math.max(27, 57 * scale);
    const across = Math.abs(down ? dy : dx), along = Math.abs(down ? dx : dy);
    if (Math.hypot(across, Math.max(0, along - 44 * scale)) > radius) continue;
    hits.push({ id: q.id, distance: Math.hypot(across, along * .65) });
  }
  hits.sort((a, b) => a.distance - b.distance);
  return hits.filter(h => h.distance <= hits[0].distance + 12).map(h => h.id);
}
