/** The captain's own ship lying in harbour: her damage, her fittings and everyone aboard at their posts. */
import { ocean } from '../decks/tide';
import { drawBehind, drawFront } from '../explore/bay-live';
import { drawBays } from '../explore/bays';
import { drawFlags, drawHull, drawSwell } from '../explore/hull';
import { drawOars } from '../explore/oars';
import { H, W } from '../explore/ships';
import { createFleetCombat } from '../fleet-battle';
import { planOf } from '../plans';
import type { Cruise } from './cruise';
import { fitOut } from './cruise-battle';
import { person } from './figures';
import { Cast } from './people';
import { roomStates } from './room-state';
import { shipLook } from './ship-look';

/** A battle that is never fought, so a ship in harbour is drawn by the code that draws her at sea. */
export function lying(cruise: Cruise) {
  const player = structuredClone(cruise.player), rooms = player.rooms;
  fitOut(player, cruise.loadout);
  const c = createFleetCombat(player);
  player.rooms = rooms;
  // Nothing has been fired, so every harpoon lies on its mount.
  for (const h of player.harpoons ?? []) h.charge = 1;
  return c;
}
export function drawMooring(canvas: HTMLCanvasElement, cruise: Cruise) {
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(2, window.devicePixelRatio || 1);
  if (!w || !h) return;
  canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
  const c = canvas.getContext('2d')!, battle = lying(cruise), ship = planOf(battle.player).vessel!;
  c.scale(ratio, ratio); ocean(c, w, h, false, .84);
  if (cruise.ending === 'lost') return;
  const wide = ship.cols * W + 400, high = ship.rise + ship.decks * H + 110, scale = Math.min((w - 8) / wide, (h - 40) / high);
  c.save();
  c.translate((w - ship.cols * W * scale) / 2, h - 6 - (ship.decks * H + 110) * scale); c.scale(scale, scale); c.lineJoin = c.lineCap = 'round';
  const look = shipLook(battle, 'player', ship), states = roomStates(battle, 'player', () => 0), poses = new Cast({ player: ship, enemy: planOf(battle.enemy).vessel! }).update(battle, 0);
  drawHull(c, ship, look); drawBays(c, ship, { live: true, landmarks: true, look });
  for (const b of ship.rooms) drawBehind(c, ship, b, states[b.id], 0, true, { landmarks: true, look });
  drawFlags(c, ship, 0); drawOars(c, ship, look, 'still');
  for (const q of poses) if (q.ship === 'player') person(c, q, 0, { quiet: true, picked: new Set() }, undefined, ship.rooms[q.room]?.kind);
  for (const b of ship.rooms) drawFront(c, ship, b, states[b.id], 0, true);
  drawSwell(c, ship, 0);
  c.restore();
}
