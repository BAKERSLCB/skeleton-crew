import type { Bay, Vessel } from '../explore/ships';

export const MIN_GAP = 80, MAX_GAP = 3000, HOOK_RANGE = 600;
type Side = 0 | 1;
type Mode = 'hold' | 'close' | 'open';
type Hands = ReadonlySet<number>;
interface Shot { side: Side; from: number; to: number; t: number }
interface Impact { side: Side; room: number; t: number }

const step = 1 / 60, speed = 240, enemyReload = 5;
const gun = (bay: Bay) => bay.kind === 'cannons' || bay.kind === 'deckgun';
const countdown = (seconds: number) => seconds <= step + 1e-9 ? 0 : seconds - step;
const advance = (t: number, duration: number) => t + step / duration >= 1 - 1e-9 ? 1 : t + step / duration;

// All room ids are local to their ship. Side 0 is the player's ship.
export class Duel {
  gap = 540;
  hp: [number, number] = [100, 100];
  mode: Mode = 'hold';
  active = false;
  result: 'won' | 'lost' | 'escaped' | null = null;
  time = 0;
  cooldown = 0;
  enemyCooldown = enemyReload;
  hooked = false;
  boarded = false;
  boardProgress: number | null = null;
  shots: Shot[] = [];
  impacts: Impact[] = [];
  line: number | null = null;
  target: number;

  private remainder = 0;
  private volley = 0;
  private replies = 0;
  private raid = 0;
  private guns: Bay[][];
  private harpoon: number;

  constructor(public ships: [Vessel, Vessel]) {
    this.guns = ships.map(ship => ship.rooms.filter(gun));
    this.harpoon = ships[0].cols - 1;
    this.target = this.guns[1][0].id;
  }

  steer(mode: Mode, staffed: Hands): string {
    if (this.result) return 'Battle over';
    if (mode !== 'hold' && !staffed.has(0)) return 'Send a pirate to Helm';
    if (mode === 'open') {
      this.line = this.boardProgress = null;
      this.hooked = false;
    } else if (mode === 'close' && (this.hooked || this.line !== null)) return 'Harpoon in use';
    this.mode = mode;
    return '';
  }

  fire(enemyRoomId: number, staffed: Hands): string {
    if (this.result) return 'Battle over';
    if (!Number.isInteger(enemyRoomId) || !this.ships[1].rooms[enemyRoomId]) return 'Pick an enemy room';
    const ready = this.guns[0].filter(bay => staffed.has(bay.id));
    if (!ready.length) return 'Send a pirate to Cannons';
    if (this.cooldown > 0) return 'Reloading';
    this.active = true;
    this.target = enemyRoomId;
    this.cooldown = Math.max(2, 3 - (ready.length - 1) * .5);
    const from = ready[this.volley++ % ready.length].id;
    this.shots.push({ side: 0, from, to: enemyRoomId, t: 0 });
    return '';
  }

  hook(staffed: Hands): string {
    if (this.result) return 'Battle over';
    if (this.hooked || this.line !== null) return 'Harpoon in use';
    if (!staffed.has(this.harpoon)) return 'Send a pirate to Harpoon';
    if (this.gap > HOOK_RANGE) return 'Sail closer to hook';
    this.active = true;
    this.mode = 'hold';
    this.line = 0;
    return '';
  }

  board(staffed: Hands): string {
    if (this.result) return 'Battle over';
    if (this.boarded) return 'Raiders aboard';
    if (this.boardProgress !== null) return 'Already boarding';
    if (!this.hooked) return this.line !== null ? 'Wait for the hook' : 'Hook the enemy first';
    if (!staffed.has(this.harpoon)) return 'Send a pirate to Harpoon';
    if (this.gap > MIN_GAP) return 'Reeling in';
    this.boardProgress = 0;
    return '';
  }

  // Match the crew's fixed steps so a slow frame cannot skip a hit or a line catching.
  tick(dtSeconds: number, staffed: Hands) {
    if (this.result || !Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    this.remainder += dtSeconds * 60;
    const frames = Math.floor(this.remainder + 1e-8);
    this.remainder -= frames;
    for (let i = 0; i < frames && !this.result; i++) {
      this.time += step;
      this.move(staffed);
      if (this.active && !this.result) this.fight();
    }
  }

  private move(staffed: Hands) {
    if (this.line !== null) {
      this.line = advance(this.line, .6);
      if (this.line === 1) {
        this.line = null;
        this.hooked = true;
      }
    } else if (this.hooked) {
      if (staffed.has(this.harpoon)) this.gap = Math.max(MIN_GAP, this.gap - speed * step);
    } else if (!staffed.has(0)) this.mode = 'hold';
    else if (this.mode === 'close') {
      this.gap = Math.max(MIN_GAP, this.gap - speed * step);
      if (this.gap === MIN_GAP) this.mode = 'hold';
    } else if (this.mode === 'open') {
      this.gap = Math.min(MAX_GAP, this.gap + speed * step);
      if (this.gap === MAX_GAP) this.result = 'escaped';
    }
  }

  private fight() {
    this.cooldown = countdown(this.cooldown);
    this.enemyCooldown = countdown(this.enemyCooldown);
    for (const impact of this.impacts) impact.t = advance(impact.t, .6);
    if (this.impacts.length) this.impacts = this.impacts.filter(hit => hit.t < 1);
    for (const shot of this.shots) {
      shot.t = advance(shot.t, .7 + this.gap / 4500);
      if (shot.t < 1) continue;
      const side = shot.side === 0 ? 1 : 0;
      const room = this.ships[side].rooms[shot.to];
      if (side === 1 && gun(room)) this.enemyCooldown += 2;
      const powder = side === 1 && (room.kind === 'cargo' || room.kind === 'armoury');
      this.hit(side, room.id, powder ? 18 : 12);
      if (this.result) break;
    }
    if (this.shots.length) this.shots = this.shots.filter(shot => shot.t < 1);
    if (this.result) return;

    if (this.boardProgress !== null) {
      this.boardProgress = advance(this.boardProgress, 2);
      if (this.boardProgress === 1) {
        this.boardProgress = null;
        this.boarded = true;
      }
    }
    if (this.boarded && (this.raid = countdown(this.raid)) === 0) {
      this.raid = 2;
      this.hit(1, this.guns[1][0].id, 10);
    }
    if (!this.result && !this.enemyCooldown) {
      const from = this.guns[1][this.replies % this.guns[1].length].id;
      const to = [this.guns[0][0].id, 0, this.harpoon][this.replies++ % 3];
      this.shots.push({ side: 1, from, to, t: 0 });
      this.enemyCooldown = enemyReload;
    }
  }

  private hit(side: Side, room: number, damage: number) {
    this.impacts.push({ side, room, t: 0 });
    this.hp[side] = Math.max(0, this.hp[side] - damage);
    if (this.hp[side] === 0) this.result = side === 1 ? 'won' : 'lost';
  }
}
