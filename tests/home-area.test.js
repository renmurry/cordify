// Run with:  node tests/home-area.test.js   (or: npm test)
// The usual area: learned from saved points or set by hand, and the "Did you mean" readings.
const H = require("../assets/js/home-area.js");

let pass = 0, fail = 0;
function expect(name, cond, extra) {
  if (cond) {
    pass++;
  } else {
    fail++;
    console.log("FAIL:", name, extra === undefined ? "" : JSON.stringify(extra));
  }
}
const near = (a, b, tol = 1e-6) => Math.abs(a - b) < tol;

// Five points around Kohima and Dimapur; nothing here depends on the place.
const saved = [ [ 25.6751, 94.1086 ], [ 25.9064, 93.7276 ], [ 26.727, 95.0128 ], [ 25.66, 94.1 ], [ 26.15, 94.5 ] ].map(([ lat, lon ]) => ({ lat, lon }));
const learned = H.fromPoints(saved);
const circle = H.parseCentre("25.67, 94.11", 150);
expect("learns an area from saved points", learned && learned.features.length > 0 && /5 saved points/.test(learned.label), learned && learned.label);
expect("needs a few points before it learns", H.fromPoints(saved.slice(0, 2)) === null);
expect("an area set by hand", circle && circle.features.length === 1 && H.kmOutside(circle, 25.67, 94.11) === 0, circle && circle.label);
expect("a centre that can't be read gives no area", H.parseCentre("somewhere", 100) === null && H.parseCentre("25.67, 94.11", 0) === null);
expect("far points are measured in km", H.kmOutside(circle, 2, 94) > 2000 && H.kmOutside(null, 2, 94) === Infinity);

// Unreadable text: a reading to offer.
for (const area of [ learned, circle, null ]) {
  const label = area ? area.label : "no area";
  for (const t of [ "25 7354, 94 3120", "25.7354., 94.3120.", "'25.7354, '94.3120", "25..7354, 94..3120", "25.7354a, 94.3120x" ]) {
    const s = H.suggest(t, area);
    expect(`did you mean 25.7354, 94.312 for "${t}" (${label})`, s && near(s.lat, 25.7354) && near(s.lon, 94.312), s);
  }
}
const sw = H.suggest("94.3120, 25.7354", learned);
expect("swapped pair: the right way round, inside the area", sw && near(sw.lat, 25.7354) && near(sw.lon, 94.312), sw);
expect("a tidy-up says so", H.suggest("25.7354., 94.3120.", null).why === "stray marks tidied up");
expect("nothing typed, nothing offered", H.suggest("  ", learned) === null);
expect("with no area, a big change is not offered", H.suggest("257354 943120", null) === null);

// Text that reads, but far from the usual area: the same digits read another way.
const cases = [
  [ `2°5'43" N, 94°18'43" E`, 2 + 5 / 60 + 43 / 3600, 94 + 18 / 60 + 43 / 3600, 25 + 43 / 60 ],
  [ "2.57354, 94.3120", 2.57354, 94.312, 25.7354 ]
];
for (const area of [ learned, circle ]) {
  for (const [ t, lat, lon, want ] of cases) {
    const f = H.farCheck(t, lat, lon, area);
    expect(`far check finds ${want} for "${t}" (${area.label})`, f && f.km > 2000 && f.suggestion && near(f.suggestion.lat, want), f);
  }
}
expect("a point inside the area is not far", H.farCheck("25.7354, 94.312", 25.7354, 94.312, learned) === null);
expect("no area, no far check", H.farCheck("2.57354, 94.3120", 2.57354, 94.312, null) === null);

console.log(`\nhome-area: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
