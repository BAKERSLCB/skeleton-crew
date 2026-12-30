import { expect, it } from 'vitest';
import { benchmarkFeatures, POLICIES, runFight, type Policy } from './benchmark';
import { nodeAt, passages } from './chart';
import type { RunState } from './contracts';
import { encounterAnswers } from './encounters';
import { createPortStock, purchase, quotePurchase } from './port';
import { commitJump, completeVisit, createRun, initializePort } from './run';
import { hydrateRun, snapshotRun } from './save';
import { refit } from './shipwright';
import { offerSpoils, openBattle, takeSpoils, type SpoilId } from './spoils';

/** A captain who gives the guns and sails all the power and leaves the ward dark: quick fights that cost hull. */
const reckless: Policy = {
  id: 'original-stations', label: 'Guns and sails, no ward',
  setup(c, order) { c.player.power = { cannons: 3, ward: 0, sails: 3, pumps: 0 }; POLICIES.find(p => p.id === 'original-stations')!.setup(c, order); },
};
const features = { ...benchmarkFeatures, port: { createPortStock, quotePurchase, purchase, mount: () => ({ dispose() {} }) } };
function fight(run: RunState) {
  const boss = nodeAt(run.chart, run.currentNode)!.kind === 'boss';
  const c = openBattle(run, boss);
  runFight(c, reckless, run.seed, boss ? 'boss' : 'opening', features);
  completeVisit(run, run.activeVisit!.id, { kind: 'battle', combat: c }, features);
}
/** Sails by way of Lantern Cay and the salvage rig, taking the better pay at each story, to the final approach. Returns the gold left at the port. */
function toApproach(run: RunState, spoil: SpoilId): number {
  let left = 0;
  for (const want of ['encounter', 'battle', 'port', 'battle', 'encounter']) {
    const to = passages(run.chart, run.currentNode).filter(e => nodeAt(run.chart, e.to)!.kind === want).sort((a, b) => b.jumpCost - a.jumpCost)[0]?.to;
    if (!to) return -1;
    commitJump(run, to);
    if (run.screen === 'encounter') completeVisit(run, run.activeVisit!.id, { kind: 'encounter', choice: encounterAnswers(run).slice(0, 2).sort((a, b) => b.choice.gold - a.choice.gold)[0].index });
    else if (run.screen === 'port') {
      initializePort(run, features);
      for (const item of ['recruit-gunner', 'recruit-mender', 'witchglass', 'shipwrights-knot'] as const) purchase(run, run.activeVisit!.stock, item);
      left = run.gold; completeVisit(run, run.activeVisit!.id, { kind: 'port' });
    } else fight(run);
    const offer = offerSpoils(run); if (offer) takeSpoils(run, offer, spoil);
    if (run.terminalOutcome) return -1;
  }
  return left;
}
const duel = (run: RunState) => { commitJump(run, 'pale-sovereign'); fight(run); return run; };

it.each<SpoilId>(['cutlasses', 'drowned-hands'])('gold earned after the port can turn the final fight, with the %s aboard: the same duel is lost without the last shipwright and won with', spoil => {
  for (let seed = 0; seed < 120; seed++) {
    const run = createRun(seed), left = toApproach(run, spoil);
    if (left < 0 || left >= 30 || run.gold < 30) continue;
    const kept = hydrateRun(snapshotRun(run)!);
    if (duel(kept).terminalOutcome !== 'lose') continue;
    const gold = run.gold;
    expect(refit(run, 'mend')).toEqual({ ok: true });
    if (duel(run).terminalOutcome !== 'win') continue;
    expect(run.gold).toBe(gold - 30 + 65);
    return;
  }
  throw new Error('no such voyage in 120 seeds');
}, 90_000);
