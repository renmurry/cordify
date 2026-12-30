/*
 * Cordify — Usual area
 * Where a person's points usually are, so a value typed wrong can be caught in the
 * paste boxes too: 2°5'43" for 25°43', 2.57354 for 25.7354, 25 7354 for 25.7354.
 *
 * The area is either learned from the points saved to history (at least MIN_POINTS),
 * or set by the person as a centre and a radius. Works anywhere in the world.
 * Pure functions, no DOM: usable in the browser (window.CordifyHomeArea) and Node.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./repair-engine.js"));
  } else {
    root.CordifyHomeArea = factory(root.CordifyRepair);
  }
})(typeof self !== "undefined" ? self : this, function (R) {
  "use strict";

  const MIN_POINTS = 3;      // saved points needed before an area is learned
  const MAX_POINTS = 500;    // the newest saved points are enough to learn from
  const NEAR_KM = 30;        // a point this close to the area is not called far
  const WORLD = { rings: [ [ [ -180, -90 ], [ 180, -90 ], [ 180, 90 ], [ -180, 90 ], [ -180, -90 ] ] ] };
  const TIDY_COST = 2;       // with no area, only readings that change this little are offered

  // An area learned from points [{ lat, lon }]. Null when there are too few.
  function fromPoints(points) {
    const pts = (points || []).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).slice(0, MAX_POINTS);
    if (pts.length < MIN_POINTS) return null;
    const est = R.estimateAreas(pts.map((p, i) => ({ id: i, text: `${p.lat}, ${p.lon}` })), { minPoints: MIN_POINTS });
    if (!est.features.length) return null;
    return { features: est.features, estimated: true, label: `learned from ${pts.length} saved point${pts.length === 1 ? "" : "s"}` };
  }

  // An area set by hand: a circle around a centre, as a 36-sided polygon.
  function fromCircle(lat, lon, radiusKm) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !(radiusKm > 0) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    const ring = [];
    const dLat = radiusKm / 111.32, dLon = radiusKm / (111.32 * Math.max(0.01, Math.cos(lat * Math.PI / 180)));
    for (let k = 0; k <= 36; k++) {
      const a = (k % 36) * Math.PI / 18;
      ring.push([ lon + dLon * Math.cos(a), Math.max(-90, Math.min(90, lat + dLat * Math.sin(a))) ]);
    }
    return { features: [ R.buildFeature({ rings: [ ring ] }, 0) ], estimated: false, label: `within ${radiusKm} km of ${+lat.toFixed(4)}, ${+lon.toFixed(4)}` };
  }

  // "25.67, 94.11" (or with ° ' " marks) and a radius -> area, or null.
  function parseCentre(text, radiusKm) {
    const s = R.splitCell(String(text || ""));
    if (!s.parts || s.parts.length !== 2) return null;
    const row = R.repairRows([ { id: 0, text: String(text) } ], { features: [ R.buildFeature(WORLD, 0) ], digitFix: false })[0];
    return row.status === "ok" ? fromCircle(row.lat, row.lon, +radiusKm) : null;
  }

  // How far a point is from the area: 0 inside, km outside. Infinity with no area.
  function kmOutside(area, lat, lon) {
    if (!area) return Infinity;
    if (R.featureAt(area.features, lon, lat)) return 0;
    let best = Infinity;
    for (const f of area.features) best = Math.min(best, R.kmToBox(lat, lon, f.bbox));
    // Inside the box of a circle but outside the circle itself: measure from the circle.
    return best === 0 ? 1 : best;
  }

  /*
   * A reading of the typed text to offer as "Did you mean …?".
   * text: what was typed (a pair). area: from fromPoints/fromCircle, or null.
   * Returns { lat, lon, sure, why } or null. Nothing is changed: the person chooses.
   *   - text that could not be read: the best reading inside the area (or, with no area,
   *     only a reading that tidies a stray mark or two).
   *   - text that reads, but far outside the area: another reading of the same digits
   *     that lands inside it (2°5'43" -> 25°43').
   */
  function suggest(text, area) {
    const raw = String(text ?? "").trim();
    if (!raw) return null;
    const features = area ? area.features : [ R.buildFeature(WORLD, 0) ];
    const r = R.repairRows([ { id: 0, text: raw } ], { features, digitFix: !!area, estimated: area ? area.estimated : false })[0];
    if (r.lat == null || ![ "ok", "fixed", "choose" ].includes(r.status)) return null;
    const best = r.candidates && r.candidates[r.chosen >= 0 ? r.chosen : 0];
    if (!area && best && best.cost > TIDY_COST) return null;
    const why = (r.notes || []).filter(n => !/^read as |possible reading|readings? possible|confirm this correction|kept as typed/.test(n)).slice(0, 2).join("; ");
    return { lat: r.lat, lon: r.lon, sure: r.status !== "choose", why: why || "stray marks tidied up", others: Math.max(0, (r.candidates || []).length - 1) };
  }

  // A point that reads but lies far outside the area: { km, suggestion } or null.
  function farCheck(text, lat, lon, area) {
    if (!area) return null;
    const off = kmOutside(area, lat, lon);
    if (off <= NEAR_KM) return null;
    const s = suggest(text, area);
    const sug = s && R.km(s.lat, s.lon, lat, lon) > 1 && kmOutside(area, s.lat, s.lon) <= NEAR_KM ? s : null;
    return { km: Math.round(off), suggestion: sug };
  }

  return { MIN_POINTS, NEAR_KM, fromPoints, fromCircle, parseCentre, kmOutside, suggest, farCheck };
});
