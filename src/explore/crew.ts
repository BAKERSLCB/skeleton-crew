import { hand } from '../decks/props';
import { black, gold, navy, oak, paper, teal } from '../decks/palette';
import { brushes } from '../study/ink';
import { type Bay, type Hull, type Kind, type Vessel, H, W } from './ships';

type Point = { x: number; y: number };
type Face = -1 | 1;
export interface Mate extends Point {
  id: string;
  name: string;
  color: string;
  kind: number;
  room: number;
  destination: number;
  facing: Face;
  climbing: boolean;
  moving: boolean;
  assigned: boolean;
}

interface Sailor extends Mate {
  rounds: number[];
  wait: number;
  berth: number;
  course: Point[];
}

export const crew = [
  ['Kit', '#f4a3c6', 6], ['Rook', '#ff9c67', 5], ['Nell', '#ffd071', 2],
  ['Vesper', '#c1acff', 4], ['Ada', '#82eac9', 0], ['Bo', '#a3dffb', 3],
  ['Cove', '#e3eb8b', 3], ['Dax', '#ff8b88', 5], ['Etta', '#ffb48e', 5],
  ['Fox', '#77d5f7', 0], ['Gale', '#e2ca8a', 6], ['Ivy', '#97e092', 1],
  ['Lark', '#a6c3ff', 3], ['Moss', '#ebaded', 5],
] as const;

// One timetable per hull. The first bay is the opening station, then the
// remainder cycle until the captain sends this individual on a specific job.
const watches: Record<Exclude<Hull, 'galleon'>, number[][]> = {
  sloop: [[0], [3], [1, 2], [2]],
  brigantine: [[0], [5], [8], [4], [1, 7, 2], [3, 6]],
  frigate: [[0], [5], [15], [11], [1, 13, 4], [2, 3, 7], [10, 9], [7], [14, 8, 12], [6]],
};

function watchFor(ship: Vessel) {
  if (ship.watches) return ship.watches;
  if (ship.id === 'galleon') throw new Error('A galleon must specify its watch');
  return watches[ship.id];
}

const stations: Partial<Record<Kind, [number, Face]>> = {
  sails: [367, -1], ward: [305, -1], pumps: [295, -1], quarters: [339, -1], cargo: [173, 1],
};
export const station = (bay: Bay): [number, Face] => stations[bay.kind] ?? [158, 1];
export const hatch = 72;
const feet = 193.12;
export const level = (row: number) => (row - 1) * H + feet;
const rowAt = (y: number) => Math.round((y - feet) / H) + 1;

// Every column has a continuous ladder. Choose the one with the shortest
// combined walk on the two floors. A pirate already climbing is constrained
// to their current ladder, including when they reverse between two rungs.
function course(from: Point, bay: Bay, berth: number, cols: number) {
  const x = bay.col * W + berth, y = level(bay.row);
  const path: Point[] = [];
  let via = from.x;
  if (from.y !== y) {
    if (from.y === level(rowAt(from.y))) {
      const distance = (rung: number) => Math.abs(rung - from.x) + Math.abs(x - rung);
      via = bay.col * W + hatch;
      for (let col = 0; col < cols; col++) {
        const candidate = col * W + hatch;
        if (distance(candidate) < distance(via)) via = candidate;
      }
      if (via !== from.x) path.push({ x: via, y: from.y });
    }
    path.push({ x: via, y });
  }
  if (via !== x) path.push({ x, y });
  return path;
}

function orient(m: Sailor, bay: Bay) {
  const next = m.course[0];
  m.moving = !!next;
  m.climbing = !!next && next.y !== m.y;
  if (!next) m.facing = m.berth === station(bay)[0] ? station(bay)[1] : m.berth > W / 2 ? -1 : 1;
  else if (!m.climbing) m.facing = next.x < m.x ? -1 : 1;
}

// Reserve the tool first. Additional arrivals stand beside the worker. Fill
// the largest remaining gap each time without shifting anyone already there.
function berth(bay: Bay, reserved: Sailor[]) {
  const principal = station(bay)[0];
  if (!reserved.some(m => m.berth === principal)) return principal;
  let best = 0, space = -1;
  for (let x = 112; x <= 390; x += 2) {
    const clearance = Math.min(...reserved.map(m => Math.abs(m.berth - x)));
    if (clearance > space) { space = clearance; best = x; }
  }
  return best;
}

export class Company {
  readonly members: Mate[];
  private sailors: Sailor[];
  private frames = 0;
  private remainder = 0;

  constructor(private ship: Vessel) {
    let patrols = 0;
    this.members = this.sailors = watchFor(ship).map((rounds, index): Sailor => {
      const [name, color, kind] = crew[index];
      const bay = ship.rooms[rounds[0]];
      const [stand, facing] = station(bay);
      return {
        id: name.toLowerCase(), name, color, kind, room: bay.id, destination: bay.id,
        x: bay.col * W + stand, y: level(bay.row), facing, berth: stand,
        moving: false, assigned: false, climbing: false, course: [],
        rounds, wait: rounds.length > 1 ? 6 + patrols++ * 49 : 0,
      };
    });
  }

  send(id: string, bayId: number): boolean {
    const sailor = this.sailors.find(m => m.id === id);
    if (!sailor || !Number.isInteger(bayId) || !this.ship.rooms[bayId]) return false;
    sailor.assigned = true;
    this.order(sailor, bayId);
    return true;
  }

  private order(m: Sailor, destination: number) {
    if (destination === m.destination) return;
    const origin = this.ship.rooms[m.destination];
    const bay = this.ship.rooms[destination];
    const freed = m.berth === station(origin)[0];
    const waiting = this.sailors.filter(q => q.destination === destination);
    m.destination = destination;
    m.berth = berth(bay, waiting);
    m.course = course(m, bay, m.berth, this.ship.cols);
    orient(m, bay);

    // A replacement physically steps over to the tool before it starts again.
    if (freed) {
      const others = this.sailors.filter(q => q.destination === origin.id);
      const relief = others.find(q => !q.moving) ?? others[0];
      if (relief) {
        relief.berth = station(origin)[0];
        relief.course = course(relief, origin, relief.berth, this.ship.cols);
        orient(relief, origin);
      }
    }
  }

  staffed(): Set<number> {
    return new Set(this.sailors.filter(m => !m.moving &&
      m.berth === station(this.ship.rooms[m.room])[0]).map(m => m.room));
  }

  // Fixed 60 Hz steps keep patrols and handovers in the same order regardless
  // of display refresh rate. Rendering and camera actions consume no time.
  tick(dtSeconds: number) {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    this.remainder += dtSeconds * 60;
    const steps = Math.floor(this.remainder + 1e-8);
    this.remainder -= steps;
    for (let i = 0; i < steps; i++) {
      this.frames++;
      for (const m of this.sailors) {
        if (m.moving) this.advance(m);
        else if (!m.assigned && m.rounds.length > 1 && --m.wait <= 0) {
          const next = (m.rounds.indexOf(m.room) + 1) % m.rounds.length;
          this.order(m, m.rounds[next]);
          m.wait = 150 + (m.kind * 23 + next * 17) % 90;
        }
      }
    }
  }

  private advance(m: Sailor) {
    const next = m.course[0];
    const axis = m.climbing ? 'y' : 'x';
    const speed = m.climbing ? 3 : 5;
    const distance = next[axis] - m[axis];
    if (Math.abs(distance) <= speed) {
      m[axis] = next[axis];
      m.course.shift();
      orient(m, this.ship.rooms[m.destination]);
    } else m[axis] += Math.sign(distance) * speed;
    m.room = rowAt(m.y) * this.ship.cols + Math.floor(m.x / W);
  }

  draw(c: CanvasRenderingContext2D, selectedId: string | null, quiet: boolean) {
    const selected = this.sailors.find(m => m.id === selectedId);
    const time = quiet ? 0 : this.frames / 60;
    c.save();
    c.lineJoin = c.lineCap = 'round';
    if (selected) trail(c, selected, time);
    // Keep the selected character in front in a crowded compartment.
    for (const m of this.sailors) if (m !== selected) drawMate(c, m, time, quiet, this.ship.enemy);
    if (selected) drawMate(c, selected, time, quiet);
    c.restore();
  }
}

function drawMate(c: CanvasRenderingContext2D, m: Mate, time: number, quiet: boolean, enemy = false) {
  const action = quiet || !m.moving ? 'idle' : m.climbing ? 'climb' : 'walk';
  const clock = action === 'idle' ? time : time * (m.climbing ? 1.95 : 1.48);
  if (enemy) return hand(c, m.x, m.y, .89 * m.facing, clock, m.kind, true, action);
  figure(c, m, m.x, m.y, .89 * m.facing, clock, action);
}

// The four extra hands on the frigate share the original Ink locomotion rig.
// Attach each distinguishing feature to the same nodding head in the cutaway
// and portrait so that a player can recognise their choice at a glance.
export function figure(c: CanvasRenderingContext2D, m: Pick<Mate, 'id' | 'kind' | 'color'>, x: number, y: number,
  scale: number, clock: number, action: 'walk' | 'climb' | 'idle') {
  hand(c, x, y, scale, clock, m.kind, false, action);
  if (!['cove', 'dax', 'etta', 'fox'].includes(m.id)) return;
  const { group, pop, path, line, fill, dot, seg } = brushes(c);
  const phase = Math.sin(clock * 2.1 + m.kind);
  group(x, y, 0, scale, Math.abs(scale));
  group(0, -52 + phase * 2, phase * .032);
  group(0, -66, phase * .048);
  switch (m.id) {
    case 'cove':
      // The cook tucks their kerchief under a floury toque.
      path('M-29 -17L-42 -28Q-55 -49 -28 -49Q-13 -66 8 -54Q37 -61 37 -38L27 -23 28 -14 -26 -9Z', paper, black, 5);
      line('M-19 -34L-14 -18M13 -37L8 -20', gold, 4);
      seg(-29, -13, 26, -19, teal, 7);
      break;
    case 'dax':
      path('M-10 7L2 14 23 10 22 26 11 22 9 38 -10 30 -21 18Z', oak, black, 4);
      fill('M-9 16L4 20 6 30Z', gold);
      seg(-18, -12, 15, 0, black, 5);
      dot(14, -1, 9, black);
      break;
    case 'etta':
      path('M-21 -4Q-50 -5 -40 -29L-54 -39 -23 -36 -30 -50 -5 -40Q31 -46 30 -14L8 -12 2 -21Z', gold, black, 5);
      seg(-31, -14, 11, -25, oak, 9);
      for (const xx of [-5, 18]) {
        dot(xx, -24, 14, black);
        dot(xx, -24, 10, gold);
        dot(xx, -24, 7, navy);
        dot(xx + 2, -26, 4, teal);
      }
      break;
    case 'fox':
      path('M-35 -22L-65 -46 -33 -37 -47 -55 -27 -49 -11 -33Z', m.color, black, 4);
      dot(-26, -25, 6, gold);
      path('M-8 6L4 11 24 9 21 23 8 36 5 26 -8 30 -16 16Z', paper, black, 4);
      break;
  }
  pop(); pop(); pop();
}

export function portrait(c: CanvasRenderingContext2D, mate: Pick<Mate, 'id' | 'kind' | 'color'>) {
  c.save();
  c.setTransform(c.canvas.width / 112, 0, 0, c.canvas.height / 112, 0, 0);
  c.clearRect(0, 0, 112, 112);
  c.lineJoin = c.lineCap = 'round';
  figure(c, mate, 54, 177, 1, 0, 'idle');
  c.restore();
}

function trail(c: CanvasRenderingContext2D, mate: Sailor, time: number) {
  const { x, y, course, color } = mate;
  c.save();
  if (course.length) {
    c.beginPath();
    c.moveTo(x, y);
    for (const p of course) c.lineTo(p.x, p.y);
    c.strokeStyle = black;
    c.lineWidth = 13;
    c.stroke();
    c.setLineDash([14, 17]);
    c.lineDashOffset = -time * 44;
    c.strokeStyle = color;
    c.lineWidth = 7;
    c.stroke();
    c.setLineDash([]);
    const goal = course.at(-1)!;
    c.beginPath();
    c.arc(goal.x, goal.y, 15, 0, Math.PI * 2);
    c.fillStyle = black;
    c.fill();
    c.lineWidth = 6;
    c.stroke();
  }
  c.beginPath();
  c.ellipse(x, y, 54, 10, 0, 0, Math.PI * 2);
  c.strokeStyle = black;
  c.lineWidth = 12;
  c.stroke();
  c.strokeStyle = color;
  c.lineWidth = 7;
  c.stroke();
  c.beginPath();
  c.moveTo(x - 20, y - 189);
  c.lineTo(x + 20, y - 189);
  c.lineTo(x, y - 168);
  c.closePath();
  c.fillStyle = paper;
  c.fill();
  c.strokeStyle = black;
  c.lineWidth = 5;
  c.stroke();
  c.restore();
}
