import { demoCatalog, demoAssetKinds } from './catalog.js';

const marks = {
  queueless: '<path d="M20 32h24M32 20v24M12 42h8l24-20h8"/>',
  agriconnect: '<path d="M17 45c15-1 25-13 30-29 2 19-4 34-25 34M19 47l17-17M19 34l4 9"/>',
  securepulse:
    '<path d="M12 31h10l5-10 7 22 6-12h12M32 12l20 8v13c0 10-7 16-20 21-13-5-20-11-20-21V20z"/>',
  skillbridge: '<path d="M12 42V29l20-14 20 14v13M18 43h28M22 35l10-8 10 8M32 27v16"/>',
  ecotrack: '<path d="M18 44a18 18 0 1 1 20 5M32 48V29l14-10M25 28l7 10"/>',
  finpilot: '<path d="M15 44V18m0 26h35M22 36l11-10 6 5 11-13m-10 0h10v10"/>',
  buildwise: '<path d="M14 46V29l18-12 18 12v17H14zM24 46V34h16v12M14 29h36"/>',
  eventsphere: '<path d="M17 22h30v26H17zM23 16v12m18-12v12M17 32h30m-20 8h10"/>',
  parcelnest:
    '<path d="M13 35h24V20H13zM37 25h8l6 7v10H13v-7m24 0v7M20 47a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm24 0a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/>',
  studiorelay: '<path d="M15 16h34v25H32l-9 7v-7h-8zM22 25h20M22 32h15"/>',
  trailledger: '<path d="M12 46l16-24 9 13 6-9 9 20H12zM27 46l6-8 9 8m-1-28h.1"/>',
  shelfsignal: '<path d="M13 44h38M16 44V21h7v23m3 0V17h8v27m3 0V24l7-3 7 20"/>',
};

const svg = (w, h, body) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  w +
  '" height="' +
  h +
  '" viewBox="0 0 ' +
  w +
  ' ' +
  h +
  '">' +
  body +
  '</svg>';
const box = (x, y, w, h, color, r = 12) =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  color +
  '"/>';
const text = (x, y, size, color, value, weight = 400) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" fill="' +
  color +
  '" font-family="sans-serif" font-size="' +
  size +
  '" font-weight="' +
  weight +
  '">' +
  value +
  '</text>';
const mark = (startup, x, y, scale) =>
  '<g transform="translate(' +
  x +
  ' ' +
  y +
  ') scale(' +
  scale +
  ')" fill="none" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">' +
  marks[startup.slug] +
  '</g>';

function practiceScreen(startup, secondary) {
  const [dark, accent, pale] = startup.palette;
  const title = startup.screens[secondary ? 1 : 0];
  let content;
  if (startup.slug === 'parcelnest' && !secondary) {
    content =
      box(38, 143, 536, 319, pale) +
      '<path d="M72 260h465m-390-94v270m128-270v270m137-270v270M72 340h465" stroke="white" stroke-width="16" fill="none"/>' +
      `<path d="M100 338h174v-78h138v-61h116" stroke="${dark}" stroke-width="9" stroke-linecap="round" fill="none"/>` +
      [
        [100, 338],
        [274, 260],
        [412, 199],
        [528, 199],
      ]
        .map(
          ([x, y]) =>
            `<circle cx="${x}" cy="${y}" r="12" fill="${accent}" stroke="${dark}" stroke-width="4"/>`,
        )
        .join('') +
      ['Pick up', 'Out for delivery', 'Delivered']
        .map(
          (label, i) =>
            box(601, 147 + i * 90, 210, 68, pale) + text(619, 188 + i * 90, 17, dark, label, 700),
        )
        .join('');
  } else if (startup.slug === 'studiorelay' && !secondary) {
    content = ['In review', 'Needs changes', 'Approved']
      .map((label, i) => {
        const x = 38 + i * 261;
        return (
          box(x, 147, 238, 303, pale) +
          text(x + 16, 182, 17, dark, label, 700) +
          [0, 1, 2]
            .map(
              (n) =>
                box(x + 16, 202 + n * 72, 206, 56, 'white', 7) +
                box(x + 28, 214 + n * 72, [40, 62, 49][(n + i) % 3], 32, accent, 4) +
                box(x + 108, 226 + n * 72, 89, 7, dark, 3),
            )
            .join('')
        );
      })
      .join('');
  } else if (startup.slug === 'trailledger' && !secondary) {
    content =
      box(38, 143, 774, 319, pale) +
      `<g fill="none" stroke="${accent}" opacity=".7"><path d="M89 390Q214 243 322 329T548 213T760 319" stroke-width="58"/><path d="M96 442Q209 300 318 386T548 270T756 373" stroke-width="12"/></g>` +
      `<path d="M90 391Q215 248 319 330T550 215T756 320" stroke="${dark}" stroke-width="5" stroke-dasharray="12 10" fill="none"/>` +
      text(72, 185, 17, dark, 'North loop inspections', 700) +
      text(604, 432, 16, dark, 'Creek crossing', 700);
  } else if (startup.slug === 'shelfsignal' && !secondary) {
    content =
      box(38, 143, 774, 319, pale) +
      [0, 1, 2]
        .map((row) => {
          const y = 227 + row * 95;
          return (
            box(61, y, 728, 8, dark, 3) +
            Array.from({ length: 12 }, (_, i) => {
              const height = 30 + ((i * 17 + row * 13) % 37);
              return box(
                71 + i * 58,
                y - height,
                29 + ((i * 7) % 20),
                height,
                (i + row) % 3 === 0 ? dark : accent,
                3,
              );
            }).join('')
          );
        })
        .join('');
  } else {
    content = ['Awaiting review', 'In progress', 'Completed', 'Ready to archive']
      .map(
        (label, i) =>
          box(38, 147 + i * 80, 774, 61, pale) +
          box(58, 169 + i * 80, 16, 16, i < 2 ? accent : dark, 4) +
          text(93, 185 + i * 80, 17, dark, label, 700) +
          box(563, 170 + i * 80, 110 - i * 15, 11, accent, 5),
      )
      .join('');
  }
  return (
    box(0, 0, 850, 500, 'white', 20) +
    box(0, 0, 850, 55, dark, 12) +
    mark(startup, 15, 7, 0.66) +
    text(68, 34, 17, 'white', startup.name, 700) +
    text(39, 106, 29, dark, title, 700) +
    content
  );
}

export function demoArtwork(slug, kind) {
  const startup = demoCatalog.find((item) => item.slug === slug);
  if (!startup || startup.photoCover || !demoAssetKinds.includes(kind)) return null;
  const [dark, accent, pale] = startup.palette;
  if (kind === 'logo')
    return svg(
      256,
      256,
      box(0, 0, 256, 256, dark, 48) +
        box(21, 21, 214, 214, accent, 37) +
        mark(startup, 20, 20, 3.4),
    );

  if (startup.openForPractice) {
    const screen = practiceScreen(startup, kind === 'screen-2');
    if (kind !== 'cover') return svg(850, 500, screen);
    return svg(
      1200,
      520,
      box(0, 0, 1200, 520, dark, 0) +
        `<path d="M518 -20h700v550H460q144-173 58-550Z" fill="${accent}" opacity=".55"/>` +
        mark(startup, 61, 82, 1.55) +
        text(64, 265, 57, 'white', startup.name, 700) +
        text(67, 314, 19, pale, 'VentureBid practice campaign') +
        '<g transform="translate(511 72) scale(.81)">' +
        screen +
        '</g>',
    );
  }

  const index = demoCatalog.indexOf(startup);
  const secondary = kind === 'screen-2';
  const screen = startup.screens[secondary ? 1 : 0];
  const layout =
    box(0, 0, 850, 500, pale, 20) +
    box(0, 0, 178, 500, dark, 20) +
    mark(startup, 17, 46, 0.58) +
    text(59, 74, 15, 'white', startup.name, 700) +
    ['Overview', startup.screens[0], startup.screens[1]]
      .map((label, i) => text(18, 132 + i * 36, 14, 'white', label))
      .join('') +
    text(217, 74, 27, dark, screen, 700) +
    text(218, 108, 13, dark, 'Fictional product demonstration') +
    box(216, 133, 594, 316, 'white') +
    (secondary
      ? Array.from(
          { length: 6 },
          (_, i) =>
            box(238, 165 + 42 * i, 550, 31, i % 2 ? pale : '#f6f7fb', 6) +
            box(255, 174 + 42 * i, 114 + ((i * 23 + index) % 177), 10, accent, 5) +
            box(661, 173 + 42 * i, 109, 13, dark, 6),
        ).join('')
      : Array.from({ length: 9 }, (_, i) => {
          const height = 38 + ((i * 37 + index * 19) % 166);
          return box(255 + 59 * i, 397 - height, 38, height, i === index ? dark : accent, 6);
        }).join(''));
  if (kind !== 'cover') return svg(850, 500, layout);
  return svg(
    1200,
    520,
    box(0, 0, 1200, 520, dark, 0) +
      '<circle cx="1040" cy="20" r="420" fill="' +
      accent +
      '" opacity=".35"/><circle cx="180" cy="510" r="300" fill="' +
      accent +
      '" opacity=".2"/>' +
      mark(startup, 69, 68, 1.6) +
      text(70, 270, 66, 'white', startup.name, 700) +
      text(73, 319, 21, pale, 'VentureBid demonstration') +
      '<g transform="translate(570 112) rotate(-4) scale(.78)">' +
      layout +
      '</g>',
  );
}
