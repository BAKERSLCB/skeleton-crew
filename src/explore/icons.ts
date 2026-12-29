// Each class has a recognisable sail plan, even on small deck selectors.
function svg(paths: string, bounds = '0 0 24 24') {
  return `<svg viewBox="${bounds}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${paths}</svg>`;
}
export const symbols = {
  anchor: svg('<circle cx="16" cy="7" r="3"/><path d="M16 10V28M10 14H22M3 19Q6 26 16 28Q26 26 29 19L23 20M29 19V25M3 19L9 20M3 19V25"/><path fill="currentColor" stroke="none" d="M16 0L18 4H14ZM0 11L4 9L7 11L4 13ZM25 11L28 9L32 11L28 13Z"/>','0 0 32 32'),
  pause: svg('<path stroke-width="3.3" d="M8 5V19M16 5V19"/>'),
  play: svg('<path d="M6 4L20 12L6 20Z" fill="currentColor"/>'),
  help: svg('<path d="M4 5Q7 3 12 6Q17 3 20 5V19Q17 17 12 20Q7 17 4 19ZM12 6V20M7 9L9 9.5M7 13L9 13.5M15 9.5L17 9M15 13.5L17 13"/>'),
  crew: svg('<circle cx="9.5" cy="8" r="3.5"/><path d="M2 20C2 12 17 12 17 20ZM16 5Q21 8 16 11M18 14Q22 15 22 20H20"/>'),
  fit: svg('<path d="M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15M7 12H17"/>'),
  locate: svg('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2V5M2 12H5M19 12H22M12 19V22"/>'),
};
export function fleetIcon(count: number) {
  const hull = '<path d="M1 19L9 20H30L39 17L32 23H6Z"/>';
  const sails = [
    '<path d="M3 18L18 3V18ZM20 3Q21 13 33 18H20ZM18 2L11 3L18 5Z"/>',
    '<path d="M4 9L14 4L13 18H3Q6 13 4 9ZM15 2H27L26 8H16ZM16 10H27L29 18H14ZM29 9L37 17H30Z"/>',
    '<path d="M1 7H10L11 11H2ZM2 12H11L12 18H1ZM13 2H25L24 8H14ZM14 9H25L27 18H12ZM26 6H34L35 10H27ZM27 11H35L37 17H28Z"/>',
    '<path d="M1 8H8V12H2ZM2 13H8V18H1ZM9 4H18V10H9ZM9 11H18V18H8ZM19 1H29L28 8H19ZM19 9H28L30 18H19ZM30 6H37L36 11H30ZM30 12H36L39 17H31Z"/>',
  ];
  return svg('<g stroke="none" fill="currentColor">' + hull + sails[count - 1] + '</g>', '0 0 40 24');
}
export function levelIcon(row: number, count: number) {
  return svg(Array.from({length: count}, (_, i) =>
    `<rect x="2" y="${(24 - 5 * count) / 2 + i * 5}" width="20" height="3" rx=".8" fill="currentColor" stroke="none" opacity="${row === i ? 1 : .29}"/>`).join(''));
}
