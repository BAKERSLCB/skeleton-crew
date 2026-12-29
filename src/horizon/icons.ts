import { symbols } from '../explore/icons';

function icon(path: string) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>';
}

export const art = {
  ...symbols,
  helm: icon('<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.2"/><path d="M12 1v9m0 4v9M1 12h9m4 0h9M4 4l6 6m4 4 6 6M4 20l6-6m4-4 6-6"/>'),
  flag: icon('<path d="M4 22V3c5-4 11 5 17 0v12c-6 5-12-4-17 0M10 7l5 5m0-5-5 5"/>'),
  hook: icon('<path d="M3 21 20 4M9 6l12-3-3 12-3-6Z"/><path d="M5 13l1 5 5 1"/>'),
  board: icon('<path d="M4 4l13 13 3-3L7 3 3 3l1 4 11 10M14 20l6-6M4 20l6-6m-6 0 6 6m9-1 2 2M15 7l3-3 3-1-1 4-3 3"/>'),
  fire: icon('<path d="m2 11 16-6 2 5-8 4m-7 2H2v-5m13-4 2 4M3 20h14M20 3l1-1m0 4h2"/><circle cx="9" cy="16" r="4"/>'),
  drop: icon('<path d="m6 9 6 6 6-6"/>'),
  sea: icon('<path d="M2 8V3h5m10 0h5v5m0 8v5h-5M7 21H2v-5M4 12q2-3 4 0t4 0 4 0 4 0"/>'),
  turn: icon('<rect x="6.5" y="8" width="15" height="9" rx="2"/><path d="M18 12v1M3 15Q0 4 11 3m-3-2 3 2-3 3"/>'),
};
