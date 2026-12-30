import { describe, expect, it, vi } from 'vitest';
import { createCombat } from './combat';
import { BOSS, nodeAt, passages } from './chart';
import { chartOutlook, commitJump, completeVisit, createRun, initializePort, previewJump } from './run';
import { fogStatus, passageForecast } from './chart-view';
import type { RunState } from './contracts';
function normal(run: RunState) { return passages(run.chart, run.currentNode).find(e=>e.jumpCost === 1)!; }
function finishVisit(run: RunState) {
  const id=run.activeVisit!.id, node=nodeAt(run.chart,run.currentNode)!;
  if (node.kind === 'encounter') return completeVisit(run,id,{kind:'encounter',choice:0});
  if (node.kind === 'port') return completeVisit(run,id,{kind:'port'});
  const combat=createCombat(run.player,node.kind === 'boss'); combat.result='win'; return completeVisit(run,id,{kind:'battle',combat});
}
describe('run transactions',()=>{
  it('inspection, selection previews and waiting do not mutate the run; accepted jump advances once',()=>{
    const run=createRun(13), id=normal(run).to, before=structuredClone(run);
    for(let i=0;i<100;i++) previewJump(run,id);
    expect(run).toEqual(before);
    const result=commitJump(run,id); expect(result.ok).toBe(true);
    expect(run.fogFront).toBe(-1); const arrived=structuredClone(run);
    expect(commitJump(run,id).ok).toBe(false); expect(run).toEqual(arrived);
    expect(commitJump(run,'missing').ok).toBe(false); expect(run).toEqual(arrived);
  });
  it.each([
    {front:-2, contacts:0, hull:180, cost:1, damage:0, fatal:false},
    {front:0, contacts:0, hull:180, cost:1, damage:30, fatal:false},
    {front:-1, contacts:0, hull:30, cost:2, damage:30, fatal:true},
    {front:0, contacts:1, hull:180, cost:1, damage:30, fatal:true},
  ])('preview matches commit at fog boundary $front/$contacts/$hull',({front,contacts,hull,cost,damage,fatal})=>{
    const run=createRun(2), edge=normal(run); edge.jumpCost=cost as 1|2;
    run.fogFront=front; run.fogContacts=contacts; run.player.hull=hull;
    const preview=previewJump(run,edge.to); expect(preview.ok).toBe(true);
    if(!preview.ok) throw Error('missing preview');
    expect(preview.damage).toBe(damage); expect(preview.fatal).toBe(fatal);
    expect(commitJump(run,edge.to)).toEqual(preview);
    expect(run.fogFront).toBe(preview.nextFront); expect(run.player.hull).toBe(hull-damage);
    expect(run.fogContacts).toBe(preview.contacts); expect(run.terminalOutcome).toBe(fatal?'lose':null);
  });
  // #20 replaced the Round 2 rule, under which the normal jump to depth 3 here was fatal.
  function caughtAtDepth2() {
    const run=createRun(2);
    for (let depth=1;depth<=2;depth++) {
      const edge=normal(run); edge.jumpCost=2; if(depth===1) nodeAt(run.chart,edge.to)!.encounterId='drowned-bell';
      commitJump(run,edge.to); expect(run.fogFront).toBe([0,1][depth-1]);
      if(depth<2) expect(finishVisit(run)).toBe(true);
    }
    return run;
  }
  it('slips clear after two treacherous passages: one 30-hull hit, a safe normal jump, then a fatal treacherous one',()=>{
    const run=caughtAtDepth2();
    expect(run.player.hull).toBe(150); expect(run.fogContacts).toBe(1); expect(run.screen).toBe('battle');
    expect(run.journal.at(-1)).toBe('Sailed to The Black Fin. Fog +2. Ghost armada contact: −30 hull. Slipped clear: front 1.');
    const arrived=structuredClone(run); expect(commitJump(run,normal(run).to).ok).toBe(false); expect(run).toEqual(arrived);
    finishVisit(run);
    const third=normal(run), next=structuredClone(run);
    expect(previewJump(run,third.to)).toMatchObject({damage:0,fatal:false,nextFront:2,separation:1,contacts:1});
    commitJump(run,third.to); expect(run.fogFront).toBe(2); expect(run.player.hull).toBe(150); expect(run.terminalOutcome).toBe(null);
    // The same passage at cost 2 is the second contact.
    next.chart.edges.find(e=>e.from===next.currentNode&&e.to===third.to)!.jumpCost=2;
    expect(previewJump(next,third.to)).toMatchObject({damage:30,fatal:true,nextFront:3,separation:0,contacts:2});
    commitJump(next,third.to); expect(next.terminalReason).toBe('Overtaken by the ghost armada'); expect(next.screen).toBe('end');
  });
  it.each([[30,0,'lose','The ghost armada sank the Wayward'],[31,1,null,'']] as const)('a first contact at %s hull leaves %s',(hull,left,outcome,reason)=>{
    const run=createRun(2); run.fogFront=0; run.player.hull=hull; const edge=normal(run), preview=previewJump(run,edge.to);
    expect(preview).toMatchObject({damage:30,fatal:outcome==='lose',nextFront:outcome?1:0,separation:outcome?0:1});
    expect(commitJump(run,edge.to)).toEqual(preview);
    expect(run.player.hull).toBe(left); expect(run.terminalOutcome).toBe(outcome); expect(run.terminalReason).toBe(reason);
  });
  it('1,000 charts: a ship that survives its first contact can always sail on to the Sovereign',()=>{
    let caught=0;
    for(let seed=0;seed<1000;seed++) {
      const run=createRun(seed); run.player.hull=run.player.maxHull=300;
      while(!run.terminalOutcome) {
        const options=passages(run.chart,run.currentNode), risky=options.find(e=>e.jumpCost===2);
        if(run.fogContacts) {
          const safe=options.filter(e=>{const p=previewJump(run,e.to);return p.ok&&!p.damage;});
          if(!safe.length) throw new Error(`seed ${seed}: no escape from ${run.currentNode}`);
          commitJump(run,safe[0].to);
        } else commitJump(run,(risky??options[0]).to);
        const caughtNow=run.fogContacts===1&&nodeAt(run.chart,run.currentNode)!.depth-run.fogFront;
        if(caughtNow!==false&&caughtNow!==1) throw new Error(`seed ${seed}: separation ${caughtNow}`);
        finishVisit(run);
      }
      expect(run.terminalOutcome).toBe('win'); caught+=run.fogContacts;
    }
    expect(caught).toBeGreaterThan(300);
  });
  it('six normal jumps stay safe and only the boss win ends the voyage',()=>{
    const run=createRun(19);
    for(let d=1;d<=6;d++) {
      commitJump(run,normal(run).to); expect(run.fogContacts).toBe(0); expect(run.terminalOutcome).toBe(null);
      const id=run.activeVisit!.id; expect(finishVisit(run)).toBe(true);
      expect(run.clearedNodeIds).toContain(run.currentNode); expect(run.activeVisit).toBe(null);
      expect(completeVisit(run,id,{kind:'port'})).toBe(false);
      expect(run.terminalOutcome).toBe(d===6?'win':null);
    }
    expect(run.currentNode).toBe(BOSS);
  });
  it('fog defeats before boss dispatch or any reward',()=>{
    const run=createRun(8);
    for(let d=1;d<=5;d++) { commitJump(run,normal(run).to); finishVisit(run); }
    run.fogFront=5; run.fogContacts=1; const gold=run.gold;
    commitJump(run,BOSS); expect(run.screen).toBe('end'); expect(run.terminalOutcome).toBe('lose');
    const combat=createCombat(run.player,true); combat.result='win';
    expect(completeVisit(run,run.activeVisit!.id,{kind:'battle',combat})).toBe(false); expect(run.gold).toBe(gold);
    expect(run.clearedNodeIds).not.toContain(BOSS);
  });
  it('rejects stale, wrong-kind and unaffordable outcomes without mutation',()=>{
    const run=createRun(1); commitJump(run,normal(run).to); const id=run.activeVisit!.id;
    nodeAt(run.chart,run.currentNode)!.encounterId='drowned-bell'; run.gold=0; const before=structuredClone(run);
    expect(completeVisit(run,'stale',{kind:'encounter',choice:0})).toBe(false);
    expect(completeVisit(run,id,{kind:'port'})).toBe(false);
    expect(completeVisit(run,id,{kind:'encounter',choice:1})).toBe(false);
    expect(run).toEqual(before);
  });
  it('encounter hull loss ends immediately and caps healing at maxHull',()=>{
    const run=createRun(1); commitJump(run,normal(run).to);
    nodeAt(run.chart,run.currentNode)!.encounterId='widows-passage'; run.player.hull=18;
    expect(completeVisit(run,run.activeVisit!.id,{kind:'encounter',choice:1})).toBe(true);
    expect(run.terminalOutcome).toBe('lose'); expect(run.activeVisit).toBe(null); expect(run.terminalReason).toBe('The haunted reef claimed the Wayward');
    const healed=createRun(1); commitJump(healed,normal(healed).to);
    nodeAt(healed.chart,healed.currentNode)!.encounterId='widows-passage'; healed.player.maxHull=200; healed.player.hull=195;
    completeVisit(healed,healed.activeVisit!.id,{kind:'encounter',choice:0}); expect(healed.player.hull).toBe(200);
  });
  it('reward and recovery happen once and defeat grants neither',()=>{
    const run=createRun(6); commitJump(run,normal(run).to); finishVisit(run); commitJump(run,normal(run).to);
    const id=run.activeVisit!.id, combat=createCombat(run.player); combat.result='win'; run.player.crew[0].health=0; run.player.crew[0].morale=20;
    const gold=run.gold;
    expect(completeVisit(run,id,{kind:'battle',combat})).toBe(true);
    expect(run.gold).toBe(gold+35); expect(run.player.crew[0].health).toBe(100); expect(run.player.crew[0].morale).toBe(28);
    const after=structuredClone(run); expect(completeVisit(run,id,{kind:'battle',combat})).toBe(false); expect(run).toEqual(after);
    const lost=createRun(6); commitJump(lost,normal(lost).to); finishVisit(lost); commitJump(lost,normal(lost).to);
    const loss=createCombat(lost.player); loss.result='lose'; lost.player.crew[0].health=0;
    const wallet=lost.gold; const finalize=vi.fn();
    completeVisit(lost,lost.activeVisit!.id,{kind:'battle',combat:loss},{boarding:{finalizeBoarding:finalize} as never});
    expect(finalize).not.toHaveBeenCalled(); expect(lost.gold).toBe(wallet); expect(lost.player.crew[0].health).toBe(0);
  });
  it('complete reset owns fresh crew, chart, wallet, equipment, stock and journal',()=>{
    const run=createRun(9); run.player.crew.push({...run.player.crew[0],name:'Fixture recruit'});
    run.gold=1; run.equipment={weapon:'chainshot',charms:['fixture-charm']}; run.fogFront=5; run.fogContacts=1;
    run.journal.push('purchase'); run.activeVisit={id:'old',nodeId:'old',stock:{sold:true}};
    expect(createRun(9)).toEqual(createRun(9)); const reset=createRun(9);
    expect(reset.player.crew).toHaveLength(3); expect(reset.player.hull).toBe(180); expect(reset.gold).toBe(25);
    expect(reset.equipment).toEqual({weapon:'roundshot',charms:[]}); expect(reset.fogFront).toBe(-2);
    expect(reset.fogContacts).toBe(0); expect(reset.activeVisit).toBe(null); expect(reset.journal).toEqual([]);
    expect(reset.player).not.toBe(run.player);
  });
  it('missing features have no stock or shopping side effects',()=>{
    const run=createRun(0); const before=structuredClone(run);
    expect(initializePort(run,{})).toBe(false); expect(run).toEqual(before);
  });
});

describe('terminal dispatch and cleanup guards',()=>{
  it('first contact bypasses ward/sails and fatal port approach never initializes stock',()=>{
    const run=createRun(44);
    for(let d=1;d<=2;d++) {commitJump(run,normal(run).to);finishVisit(run);}
    const port=run.chart.nodes.find(n=>n.kind==='port')!;
    run.fogFront=2; run.player.hull=30; run.player.ward=100; run.player.power.sails=3;
    const createStock=vi.fn(); const rooms=structuredClone(run.player.rooms);
    commitJump(run,port.id);
    expect(run.player.hull).toBe(0); expect(run.player.ward).toBe(100); expect(run.player.rooms).toEqual(rooms);
    expect(run.screen).toBe('end'); expect(initializePort(run,{port:{createPortStock:createStock} as never})).toBe(false);
    expect(createStock).not.toHaveBeenCalled();
  });
  it('locks completion while owner cleanup runs before recovery and reward',()=>{
    const run=createRun(0); commitJump(run,normal(run).to); finishVisit(run); commitJump(run,normal(run).to);
    const id=run.activeVisit!.id, combat=createCombat(run.player), gold=run.gold;
    combat.result='win';run.player.crew[0].health=0;
    const cleanup=vi.fn(()=>{
      expect(run.gold).toBe(gold);expect(run.player.crew[0].health).toBe(0);
      expect(completeVisit(run,id,{kind:'battle',combat})).toBe(false);
    });
    expect(completeVisit(run,id,{kind:'battle',combat},{boarding:{finalizeBoarding:cleanup} as never})).toBe(true);
    expect(cleanup).toHaveBeenCalledTimes(1); expect(run.gold).toBe(gold+35); expect(run.pendingTransition).toBe(false);
  });
});

describe('chart forecast (#20)',()=>{
  const words=(run:RunState)=>Object.fromEntries(chartOutlook(run));
  it('tells the next stops from places farther on, cleared, covered and out of reach',()=>{
    const run=createRun(2); let outlook=words(run);
    expect(outlook.anchorage).toBe('here'); expect(passages(run.chart,run.currentNode).map(e=>outlook[e.to])).toEqual(['safe','safe','safe']);
    expect(outlook[BOSS]).toBe('ahead');
    commitJump(run,normal(run).to); finishVisit(run); outlook=words(run);
    const next=passages(run.chart,run.currentNode).map(e=>e.to), depth=(d:number)=>run.chart.nodes.filter(n=>n.depth===d).map(n=>n.id);
    expect(outlook.anchorage).toBe('cleared');
    // The other places at this depth, and any place no passage leads to, are out of reach.
    expect(depth(1).filter(id=>id!==run.currentNode).map(id=>outlook[id])).toEqual(['unreachable','unreachable']);
    for(const id of depth(2)) expect(outlook[id]).toBe(next.includes(id)?'safe':'unreachable');
    run.fogFront=1; run.fogContacts=0; expect(words(run)[depth(1).find(id=>id!==run.currentNode)!]).toBe('covered');
  });
  it('marks each next stop from the same forecast that Sail commits',()=>{
    const run=createRun(2), [a,b]=passages(run.chart,run.currentNode); a.jumpCost=1; b.jumpCost=2; run.fogFront=-1;
    expect([words(run)[a.to],words(run)[b.to]]).toEqual(['safe','danger']);
    run.fogContacts=1; expect([words(run)[a.to],words(run)[b.to]]).toEqual(['safe','fatal']);
    run.fogContacts=0; run.player.hull=30; expect(words(run)[b.to]).toBe('fatal');
  });
  it('words the cost, damage, separation and outcome before Sail, and drops the old warning',()=>{
    const run=createRun(2), edge=normal(run), told=()=>passageForecast(previewJump(run,edge.to));
    expect(told()).toBe('Normal passage · Fog +1 → front -1, separation 2 · No hull damage');
    edge.jumpCost=2; run.fogFront=-1;
    expect(told()).toBe('⚠ Treacherous passage · Fog +2: −30 hull, then you slip clear → front 0, separation 1');
    run.player.hull=30; expect(told()).toBe('⚠ Treacherous passage · Fog +2 → front 1, separation 0 · −30 hull · FATAL: ship sinks');
    run.player.hull=180; run.fogContacts=1; expect(told()).toMatch(/FATAL: second contact$/);
    expect(fogStatus(run)).toBe('Fog advances on sailing · Front -1 · Separation 1 · Next contact is fatal');
    run.fogContacts=0; expect(fogStatus(run)).toBe('Fog advances on sailing · Front -1 · Separation 1');
  });
});
