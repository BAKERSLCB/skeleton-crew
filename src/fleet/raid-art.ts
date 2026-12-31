/** The same little brass-bound chest on the sailing orders, the hold and the returning pirate.
 * Paths in 40 × 32 units. Build the canvas version lazily so markup can also be rendered off the ship. */
const oak = '#ae411e', iron = '#111a2e', gold = '#ffb338', light = '#fff39b';
const parts = [
  [iron, 'M2 15Q2 5 9 5H31Q38 5 38 15V18H37V30H3V18H2Z'],
  [oak, 'M4 15Q4 7 10 7H30Q36 7 36 15ZM5 18H35V28H5Z'],
  ['#ee7521', 'M6 12Q7 8 11 8H30Q33 8 34 12ZM5 18H35V21H5Z'],
  [gold, 'M4 14H36V16H4ZM5 26H35V28H5ZM8 14Q8 8 11 7H15Q12 10 12 14V27H8ZM28 14Q28 8 25 7H29Q32 9 32 14V27H28Z'],
  [light, 'M9 13Q9 9 11 7H14Q11 10 11 13ZM29 13Q29 10 26 7H29Q31 10 31 13ZM5 14H35V15H5ZM8 18H10V25H8ZM28 18H30V25H28Z'],
  [iron, 'M15 13H25V21L22 24H18L15 21Z'],
  [gold, 'M16 14H24V20L21 23H19L16 20Z'],
  [light, 'M16 14H24V16H16ZM5 0L6.4 3.6L10 5L6.4 6.4L5 10L3.6 6.4L0 5L3.6 3.6ZM36 0L37 2.8L40 4L37 5L36 8L35 5L32 4L35 2.8Z'],
  [iron, 'M18.5 17.8A1.5 1.5 0 1 1 21.5 17.8L21 19L21.5 21H18.5L19 19Z'],
];
export const chestIcon = '<svg class="treasure" aria-hidden="true" viewBox="0 0 40 32">' +
  parts.map(([fill, d]) => `<path fill="${fill}" d="${d}"/>`).join('') + '</svg>';
let paths: Path2D[] | undefined;
export function drawChest(c: CanvasRenderingContext2D, x: number, y: number, w: number) {
  paths ??= parts.map(([, d]) => new Path2D(d));
  c.save(); c.translate(x - w / 2, y - w * .4); c.scale(w / 40, w / 40);
  c.lineJoin = 'round'; c.strokeStyle = '#fff198'; c.lineWidth = 3;
  c.stroke(paths[0]);
  paths.forEach((path, i) => { c.fillStyle = parts[i][0]; c.fill(path); });
  c.restore();
}
