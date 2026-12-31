/**
 * Player-facing threats: boarders (#14) and the aimed broadside (#43). Pure reads of the combat state, so the
 * same facts drive the command strip, the canvas markers and the teaching tip.
 */
import { incomingBroadside, ROOM_NAMES, type Combat, type Pirate } from './combat';
import { BOARDING, engaged, occupants, stationary } from './boarding';
import { incomingShots } from './gunnery';
import { isJammed } from './chainshot';
import { smotherer } from './fire-shot';
import { cuttingLine, harpoonLines, HARPOON } from './harpoon';
import { arrivalSeconds, roomDistance, STEP_SECONDS } from './movement';
import { kindAt, planOf, spaceName } from './plans';
import { cutOff, STRIP, stripper } from './strip';

export type ThreatKind = 'hook' | 'crossing' | 'boarder' | 'capturing' | 'captured' | 'aimed';
export interface Threat {
  kind: ThreatKind; room: number; attacker: string; seconds: number;
  /** Aimed broadsides only: why the shot is waiting, and who is bracing the room or on the way. */
  held?: 'captured' | 'jammed' | 'unpowered'; bracer?: string; runner?: string;
  /** Fire shot (#16), and whether whoever is on the way gets there too late to smother it. */
  fire?: true; late?: true;
  /** Fire shot only: the boarder in that room, who has to be beaten before anyone can smother it, and who of ours is fighting them. */
  foe?: string; fighter?: string;
  /** Boarders only: walking through on their way out, so they start no capture here. */
  passing?: boolean;
  /** Fleet hulls (#85): this space's own name, since room numbers mean different things on each plan, and which gun is aiming. */
  place?: Place; gun?: number;
  /** A `hook` that is a harpoon's line (#75), not a boarder's: it holds and winds us in, and `gun` is the enemy mount it runs to. `seconds` is how much longer it can last. */
  harpoon?: { cut: number | null };
  /** Fleet hulls: where a boarder who has just come over the rail is going. */
  heading?: string;
  /**
   * Fleet hulls (#76): how many people this one warning is about. Each raider is counted in exactly one. `crossing` of
   * them are on the rope, for a party still coming over.
   */
  count?: number; crossing?: number;
  /** Fleet hulls: a `hook` that is not in the air yet. The party is on its way to the enemy rail. */
  mustering?: true;
  /** The salvage rig's boarders, on their way to Cargo hold or in it (#27). `cut-off` from the hook on while one of ours is in hers. Once it is theirs: `working` while planks are going, when `seconds` is until the next load; `fought` while our crew keep them from it; `leaving` on their way home. */
  strip?: 'coming' | 'working' | 'fought' | 'cut-off' | 'leaving';
  /** Fleet hulls: a defender keeps them at the rail. */
  stopped?: boolean;
}
interface Place { name: string; system: string | null; effect: string }
const SEVERITY: Record<ThreatKind, number> = { captured: 0, capturing: 1, boarder: 2, crossing: 3, hook: 4, aimed: 5 };
/** What stops working when a room is captured, and in plain words. Quarters is the sick bay (#50); Cargo hold has nothing to lose. */
export const ROOM_SYSTEM_EFFECT = ['cannons stop charging', 'ward stops recharging', 'sails stop dodging', 'pumps stop draining', 'no system here, but boarders keep fighting', 'your crew cannot heal there'] as const;
export const ROOM_SYSTEM = ['Cannons', 'Ward', 'Sails', 'Bilge pumps', null, 'Healing'] as const;

const NOTHING = { system: null, effect: 'no system here, but boarders keep fighting' };
const KIND_EFFECT: Record<string, Omit<Place, 'name'>> = {
  cannons: { system: 'Gun', effect: 'these guns stop loading' }, deckgun: { system: 'Gun', effect: 'this gun stops loading' },
  ward: { system: 'Ward', effect: 'ward stops recharging' }, sails: { system: 'Sails', effect: 'the winch is lost and the sails pull at half' },
  rigging: { system: 'Sails', effect: 'this canvas stops pulling' }, pumps: { system: 'Pumps', effect: 'these pumps stop draining' },
  harpoon: { system: 'Harpoon', effect: 'this harpoon is lost, and no party can leave by this rail' },
  helm: { system: 'Helm', effect: 'your helm is out of your hands' },
  oars: { system: 'Oars', effect: 'nobody can row there' },
  infirmary: { system: 'Healing', effect: 'your crew cannot heal there' },
};
/** A fleet space in words; undefined on the voyage ship, whose six rooms keep their own tables above. */
function placeOf(c: Combat, room: number): Place | undefined {
  if (!c.player.hullClass) return undefined;
  const plan = planOf(c.player), name = spaceName(c.player, room);
  const { system, effect } = plan.sickBay === room ? KIND_EFFECT.infirmary : KIND_EFFECT[kindAt(c.player, room) ?? ''] ?? NOTHING;
  // Losing one of several leaves the others working, so the warning names the one.
  const several = Object.values(plan.stations).some(all => all.includes(room) && all.length > 1) || (kindAt(c.player, room) === 'oars' && plan.spaces.filter(s => s.kind === 'oars').length > 1);
  return { name, system: several ? name : system, effect: several ? effect.replace(/^ward/, 'this ward') : effect };
}
const roomOf = (t: Threat) => t.place?.name ?? ROOM_NAMES[t.room];
const onward = (t: Threat) => t.heading ? `, heading for ${t.heading}` : '';
const effectOf = (t: Threat) => t.place?.effect ?? ROOM_SYSTEM_EFFECT[t.room];

/** Cannons, Helm and Ward. */
const inWords = (names: string[]) => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
/** Raiders on their way over, as one party: how many, which rail and what they are after, from the moment they muster (#76). */
function comingOver(c: Combat): Threat[] {
  const party = c.enemy.crew.filter(p => p.health > 0 && p.transit && !p.transit.retreat && p.transit.destinationShip === 'player');
  if (!party.length) return [];
  const { rail } = planOf(c.player), plan = planOf(c.enemy), hook = c.boarding.hooks.enemy;
  const rope = party.filter(p => p.transit!.phase === 'crossing').sort((a, b) => a.transit!.remaining - b.transit!.remaining);
  const walk = (p: Pirate) => p.travel > 0 ? arrivalSeconds(c.enemy.rooms, p, plan) : roomDistance(p.room, plan.rail, plan) * STEP_SECONDS;
  const fixing = party.find(p => p.transit!.phase === 'attachment'), next = [...party].sort((a, b) => walk(a) - walk(b))[0], first = rope[0] ?? fixing ?? next;
  const goals = [...new Set(party.map(p => p.transit!.destinationRoom))].filter(id => id !== rail).map(id => spaceName(c.player, id));
  return [{
    kind: rope.length ? 'crossing' : 'hook', ...(rope.length || hook.line ? {} : { mustering: true }), room: rail, attacker: first.name, count: party.length, crossing: rope.length, ...(goals.length ? { heading: inWords(goals) } : {}),
    seconds: rope.length ? first.transit!.remaining : (fixing ? fixing.transit!.remaining : walk(next) + (hook.line ? 0 : BOARDING.attach)) + BOARDING.cross,
  }];
}
/** Raiders already aboard: each walk by where it ends, everyone else by the space they are in. */
function aboard(c: Combat): Threat[] {
  const here = c.enemy.crew.filter(onPlayerShip), walkers = here.filter(p => p.travel > 0 && !p.transit), plan = planOf(c.player), threats: Threat[] = [];
  const seconds = (p: Pirate) => arrivalSeconds(c.player.rooms, p, plan);
  for (const room of new Set(walkers.map(p => p.destination))) {
    const group = walkers.filter(p => p.destination === room).sort((a, b) => seconds(a) - seconds(b));
    threats.push({ kind: 'boarder', room, attacker: group[0].name, seconds: seconds(group[0]), count: group.length });
  }
  for (const room of new Set(here.filter(p => !walkers.includes(p)).map(p => p.room))) {
    const group = here.filter(p => !walkers.includes(p) && p.room === room), staying = group.filter(p => p.travel === 0), { captured, progress } = c.boarding.capture.player[room];
    const goals = [...new Set(group.flatMap(p => p.objective ?? []))].map(id => spaceName(c.player, id));
    const base = { room, attacker: (staying[0] ?? group[0]).name, count: group.length, ...(goals.length ? { stopped: true, heading: inWords(goals) } : {}) };
    if (captured) threats.push({ ...base, kind: 'captured', seconds: 0 });
    else if (progress > 0) threats.push({ ...base, kind: 'capturing', seconds: Math.max(0, BOARDING.capture - progress) });
    else threats.push({ ...base, kind: 'boarder', seconds: 0, ...(staying.length ? {} : { passing: true }) });
  }
  return threats;
}
/** Iron holding us by the rail (#75). */
const harpooned = (c: Combat): Threat[] => harpoonLines(c, 'enemy').map(h =>
  ({ kind: 'hook', room: planOf(c.player).rail, attacker: 'Harpoon', seconds: HARPOON.hold - h.line!, gun: h.space, harpoon: { cut: cuttingLine(c, 'player') === h ? HARPOON.cut - h.cut! : null } }));
/** The voyage's boarders, one warning each. */
function voyageRaiders(c: Combat): Threat[] {
  const threats: Threat[] = [];
  for (const p of c.enemy.crew) {
    if (p.health <= 0) continue;
    const t = p.transit;
    if (t && !t.retreat && t.destinationShip === 'player') {
      const room = t.destinationRoom;
      if (t.phase === 'attachment') threats.push({ kind: 'hook', room, attacker: p.name, seconds: t.remaining + BOARDING.cross });
      else if (t.phase === 'crossing') threats.push({ kind: 'crossing', room, attacker: p.name, seconds: t.remaining });
    }
  }
  c.boarding.capture.player.forEach((capture, room) => {
    const boarders = c.enemy.crew.filter(p => onPlayerShip(p) && p.room === room);
    if (!boarders.length) return;
    const staying = boarders.find(p => p.travel === 0), attacker = (staying ?? boarders[0]).name;
    if (capture.captured) threats.push({ kind: 'captured', room, attacker, seconds: 0 });
    else if (capture.progress > 0) threats.push({ kind: 'capturing', room, attacker, seconds: Math.max(0, BOARDING.capture - capture.progress) });
    else threats.push({ kind: 'boarder', room, attacker, seconds: 0, ...(staying ? {} : { passing: true }) });
  });
  return threats;
}
/** Threats against the player's ship, most severe first, then by room. */
export function playerThreats(c: Combat): Threat[] {
  const threats = c.helm ? [...comingOver(c), ...harpooned(c), ...aboard(c)] : voyageRaiders(c), soonest = incomingBroadside(c);
  for (const shot of c.shots ? incomingShots(c) : soonest ? [soonest] : []) {
    const gun = shot.gun, here = shot.fire && !shot.bracer ? occupants(c, 'player', shot.room) : [], foe = here.find(p => p.faction === 'enemy' && p.health > 0);
    const fighter = foe && here.find(p => p.faction === 'player' && p.health > 0 && stationary(p));
    const runner = c.player.crew.find(p => p.health > 0 && p.shipId === 'player' && !p.transit && p.travel > 0 && p.destination === shot.room);
    threats.push({
      kind: 'aimed', room: shot.room, attacker: 'Broadside', seconds: shot.seconds,
      ...(shot.held ? { held: c.boarding.capture.enemy[gun ?? 0].captured ? 'captured' as const : isJammed(c, c.enemy, 0) ? 'jammed' as const : 'unpowered' as const } : {}),
      ...(shot.bracer ? { bracer: shot.bracer.name } : runner ? { runner: runner.name } : {}),
      ...(shot.fire ? { fire: true as const, ...(runner && !shot.held && arrivalSeconds(c.player.rooms, runner, planOf(c.player)) >= shot.seconds ? { late: true as const } : {}), ...(foe ? { foe: foe.name } : {}), ...(fighter ? { fighter: fighter.name } : {}) } : {}),
      ...(gun === undefined ? {} : { gun }),
    });
  }
  if (c.player.hullClass) for (const t of threats) t.place = placeOf(c, t.room);
  // What the salvage rig's people are in Cargo hold for, from the hook on.
  if (c.strip) for (const t of threats) if (t.room === STRIP.room && t.kind !== 'aimed') {
    const inside = occupants(c, 'player', STRIP.room).filter(p => p.faction === 'enemy' && p.health > 0);
    t.strip = t.kind !== 'captured' ? cutOff(c) ? 'cut-off' : 'coming' : stripper(c) ? 'working' : inside.some(p => engaged(c, p)) ? 'fought' : cutOff(c) ? 'cut-off' : 'leaving';
    if (t.strip === 'working') t.seconds = STRIP.seconds - c.strip.progress;
  }
  return threats.sort((a, b) => SEVERITY[a.kind] - SEVERITY[b.kind] || a.room - b.room);
}
const onPlayerShip = (p: Pirate) => p.health > 0 && p.shipId === 'player' && p.transit?.phase !== 'crossing';

/** A boarder who costs nothing as things stand, so other danger comes first: passing through, or kept from the planks (#27). */
export const harmless = (t: Threat) => !!t.passing || t.strip === 'cut-off' || t.strip === 'leaving';
/** Identity of the current set of threats; a change means a new urgent alert. A boarder on their way out is not one, room after room. */
export function threatKey(threats: Threat[]): string { return threats.filter(t => !t.passing).map(t => `${t.kind}:${t.room}:${t.attacker}`).join('|'); }
export function isNewAlert(previousKey: string, threats: Threat[]): boolean {
  const before = new Set(previousKey ? previousKey.split('|') : []);
  return threats.some(t => !t.passing && !before.has(`${t.kind}:${t.room}:${t.attacker}`));
}

/** Whole seconds keep the live region from re-announcing ten times a second. */
const countdown = (t: Threat) => `${Math.max(1, Math.ceil(t.seconds - 1e-6))}s`;
export function threatText(t: Threat): string {
  const room = roomOf(t), many = (t.count ?? 1) > 1, rest = (t.count ?? 1) - (t.crossing ?? 1);
  if (many || t.stopped || t.mustering) return partyText(t, room, rest);
  if (t.strip) return stripText(t, room);
  switch (t.kind) {
    case 'hook':
      if (t.harpoon) return `⚠ An enemy harpoon holds us at your ${room}. ${t.harpoon.cut === null ? 'Cut the line from the helm, or break its mount' : `Cutting the line: ${Math.max(1, Math.ceil(t.harpoon.cut - 1e-6))}s`}.`;
      return `⚠ Enemy hook on your ${room} · boarder lands in ${t.seconds.toFixed(1)}s${onward(t)}. Send crew to ${room}.`;
    case 'crossing': return `⚠ ${t.attacker} crossing to your ${room} · lands in ${t.seconds.toFixed(1)}s${onward(t)}. Send crew to ${room}.`;
    case 'boarder': return t.passing ? `⚠ ${t.attacker} is passing through your ${room}.` : t.seconds > 0 ? `⚠ ${t.attacker} is aboard and reaches your ${room} in ${t.seconds.toFixed(1)}s. Send crew to ${room}.` : `⚠ ${t.attacker} is fighting in your ${room}. Keep crew there or it will be captured.`;
    case 'capturing': return `⚠ ${t.attacker} capturing your ${room} · ${t.seconds.toFixed(1)}s left. Send crew to ${room} now.`;
    case 'captured': return `⚠ ${room} captured: ${effectOf(t)}. Send crew to defeat ${t.attacker}; control returns when no boarder remains.`;
    case 'aimed':
      if (t.held) return `${t.fire ? 'Fire shot' : 'Broadside'} at your ${room} on hold: ${t.gun === undefined ? 'enemy Cannons are' : 'that gun is'} ${t.held === 'unpowered' && t.gun !== undefined ? 'not being worked' : t.held}.`;
      if (t.fire) return `⚠ Fire shot at your ${room} in ${countdown(t)}. ${t.bracer ? `${t.bracer} will smother it.` : t.fighter ? `${t.fighter} must beat ${t.foe} there before smothering it.` : t.foe ? `${t.runner ? `${t.runner} is on the way, but` : 'Send crew there, but they'} must beat ${t.foe} before smothering it.` : t.late ? `${t.runner} will be too late to smother it, but can put the fire out.` : t.runner ? `${t.runner} is on the way to smother it.` : 'Your ward will not stop it. Send crew there to smother it.'}`;
      return `⚠ Broadside at your ${room} in ${countdown(t)}. ${t.bracer ? `${t.bracer} is bracing: half the fire and breach risk.` : t.runner ? `${t.runner} is on the way to brace.` : 'Send crew there to brace, or power Sails to dodge.'}`;
  }
}
/** The salvage rig's boarders in our Cargo hold: what they are after, what the next load costs and what stops it (#27). */
function stripText(t: Threat, room: string): string {
  const who = t.attacker, cost = `−${STRIP.hull} hull`, rate = `${cost} every ${STRIP.seconds}s. Send crew there.`, cut = t.strip === 'cut-off' && 'but cannot strip it while your crew are in hers.';
  switch (t.kind) {
    case 'hook': case 'crossing': return `⚠ ${t.kind === 'hook' ? 'Enemy hook on' : `${who} crossing to`} your ${room} · lands in ${t.seconds.toFixed(1)}s${cut ? `, ${cut}` : ` to strip it: ${rate}`}`;
    case 'capturing': return `⚠ ${who} takes your ${room} in ${t.seconds.toFixed(1)}s, ${cut || `then strips it: ${rate}`}`;
    case 'captured': return t.strip === 'working' ? `⚠ ${who} is stripping your ${room}: ${cost} in ${countdown(t)}. Send crew there to stop it.`
      : t.strip === 'cut-off' ? `⚠ ${who} cannot strip your ${room} while your crew are in hers. Send someone to defeat ${who}.` : t.strip === 'leaving' ? `⚠ ${who} is leaving your ${room}.` : `⚠ Your crew have stopped the stripping in ${room}. Keep them there until ${who} is beaten.`;
    default: return t.passing ? `⚠ ${who} is passing through your ${room}.` : cut ? `⚠ ${who} is fighting in your ${room}, ${cut}` : `⚠ ${who} is fighting to strip your ${room}. Keep crew there to stop it.`;
  }
}
/** Fleet battles: several raiders in one warning, or one who is still mustering or held at the rail (#76). */
function partyText(t: Threat, room: string, rest: number): string {
  const n = t.count!, others = n > 1 ? `${t.attacker} and ${n - 1} other${n > 2 ? 's' : ''}` : t.attacker, are = n > 1 ? 'are' : 'is', send = `Send crew to ${room}`;
  switch (t.kind) {
    case 'hook': if (t.mustering) return `⚠ ${n > 1 ? `Enemy party of ${n} is` : `${t.attacker} is`} mustering to board at your ${room} · ${n > 1 ? 'first ' : ''}lands in about ${Math.ceil(t.seconds)}s${onward(t)}. ${send}.`;
      return `⚠ Enemy hook on your ${room} · ${n} boarders, first lands in ${t.seconds.toFixed(1)}s${onward(t)}. ${send}.`;
    case 'crossing': return `⚠ ${t.crossing} boarder${t.crossing === 1 ? '' : 's'} crossing to your ${room}${rest ? `, ${rest} more to follow` : ''} · ${t.crossing === 1 ? '' : 'first '}lands in ${t.seconds.toFixed(1)}s${onward(t)}. ${send}.`;
    case 'capturing': return `⚠ ${others} capturing your ${room} · ${t.seconds.toFixed(1)}s left. ${send} now.`;
    case 'captured': return `⚠ ${room} captured: ${effectOf(t)}. Send crew to defeat ${others}; control returns when no boarder remains.`;
    default:
      if (t.passing) return `⚠ ${others} ${are} passing through your ${room}.`;
      if (t.seconds > 0) return `⚠ ${others} are aboard and reach your ${room}, the first in ${t.seconds.toFixed(1)}s. ${send}.`;
      return t.stopped ? `⚠ ${others} ${are} fighting in your ${room}${onward(t)}. Keep crew there to stop them.` : `⚠ ${others} are fighting in your ${room}. Keep crew there or it will be captured.`;
  }
}
/** Short label drawn on the canvas, on a tab beside the threatened room. */
export function threatBadge(t: Threat): string {
  switch (t.kind) {
    case 'hook': return t.harpoon ? '⚠ HARPOON' : `⚠ ${t.mustering ? 'PARTY' : 'HOOK'} ${t.seconds.toFixed(0)}s`;
    case 'crossing': return `⚠ BOARDER ${t.seconds.toFixed(0)}s`;
    case 'boarder': return '⚠ BOARDER';
    case 'capturing': return `⚠ CAPTURING ${t.seconds.toFixed(1)}s`;
    case 'captured': if (t.strip) return { working: `⚠ STRIPPING ${countdown(t)}`, 'cut-off': 'CUT OFF', fought: 'STRIPPING HELD', leaving: 'LEAVING', coming: '⚠ BOARDER' }[t.strip]; { const system = t.place ? t.place.system : ROOM_SYSTEM[t.room]; return system ? `CAPTURED · ${system.toUpperCase()} OFF` : 'CAPTURED'; }
    case 'aimed': return t.fire ? t.held ? 'FIRE HELD' : `${t.bracer ? 'GUARDED' : 'FIRE'} ${countdown(t)}` : t.held ? 'AIM HELD' : `${t.bracer ? 'BRACED' : 'AIMED'} ${countdown(t)}`;
  }
}

/** The boarding half of a tab shared with a broadside: "BOARDER · AIMED 3s". What a capture stops is on the command line. */
export function sharedBadge(t: Threat): string {
  return t.kind === 'captured' && !t.strip ? 'CAPTURED' : t.kind === 'capturing' ? `CAPTURING ${countdown(t)}` : threatBadge(t).replace('⚠ ', '');
}

/** The first hostile hook that is visibly attached or crossing; a cancelled queue never counts. */
export function firstVisibleHook(c: Combat): Threat | null {
  return playerThreats(c).find(t => t.kind === 'hook' || t.kind === 'crossing') ?? null;
}
/** Nearest conscious home pirate who could answer a threat in `room` (stable ID tie-break). */
export function suggestedDefender(c: Combat, room: number): Pirate | null {
  return c.player.crew.filter(p => p.health > 0 && p.shipId === 'player' && !p.transit)
    .sort((a, b) => roomDistance(a.room, room, planOf(c.player)) - roomDistance(b.room, room, planOf(c.player)) || (a.id < b.id ? -1 : 1))[0] ?? null;
}
export function hookTipText(c: Combat, t: Threat): { title: string; body: string; example: string } {
  const room = roomOf(t), defender = suggestedDefender(c, t.room);
  return {
    title: `Boarders! A hook is on your ${room}.`,
    body: t.strip ? `Once a lone boarder has captured it, in ${BOARDING.capture}s, you lose ${STRIP.hull} hull every ${STRIP.seconds}s. Crew in the room fight back.`
      : `A lone boarder captures a room in ${BOARDING.capture}s and its system stops (${effectOf(t)}). Crew in the room fight back.`,
    example: defender ? (defender.room === t.room && !defender.travel ? `${defender.name} is already in ${room}: keep them there.` : `Try: select ${defender.name}, then tap your ${room}.`) : `Select a pirate, then tap your ${room}.`,
  };
}
/** The first fire shot, taught once like the first hook (#16). */
export function fireTipText(c: Combat, t: Threat): { title: string; body: string; example: string } {
  const room = roomOf(t), p = smotherer(c, t.room, t.seconds);
  return {
    title: `Fire shot! It is aimed at your ${room}.`,
    body: `It lands in ${countdown(t)}, past your ward. A pirate standing there smothers it.`,
    example: t.bracer ? `${t.bracer} is there: keep them there.` : p ? `Try: select ${p.name}, then tap your ${room}.` : `Select a pirate, then tap your ${room}.`,
  };
}
export const fireWarning = (c: Combat): Threat | null => playerThreats(c).find(t => t.kind === 'aimed' && t.fire && !t.held) ?? null;
