// Checks the model against the four published cases. Run: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const Model = require("./model.js");

const near = (actual, expected, what) =>
  assert.ok(Math.abs(actual - expected) < 0.000051, `${what}: got ${actual}, paper ${expected}`);

const IDS = Model.FACTORS.map((f) => f.id);
const CASES = [
  { x: [25, 170, 80, 7.8, 45, 1.2, 0.9, 3.2, 9.2147], j: [1, 5, 3, 5, 2, 2, 3, 2, 5],
    p: [1, 0.9986, 0.899, 1, 0.899, 0.8834, 0.9873, 0.9002, 0.9981],
    pi: [0, 0, 0, 0.0021, 1], n: 0.9979, c: 0.9989, conf: "61.38", dist: 0.9979, stage: 5, weakest: "water" },
  { x: [30, 130, 70, 2.1, 48, 2.5, 2.2, 2.9, 34.9206], j: [1, 3, 2, 5, 3, 3, 4, 2, 3],
    p: [0.9998, 0.9002, 0.9002, 0.9879, 0.6083, 0.9644, 0.9813, 0.9879, 0.8938],
    pi: [0, 0, 1, 0.1746, 0], n: 0.8254, c: 0.9127, conf: "53.96", dist: 0.8254, stage: 3, weakest: "weight" },
  { x: [70, 180, 70, 1.8, 76, 2, 1.6, 3, 41.0494], j: [4, 5, 2, 4, 4, 3, 3, 2, 3],
    p: [0.9002, 1, 0.9002, 0.9002, 0.9994, 0.9998, 0.7892, 0.9751, 0.9995],
    pi: [0, 0, 1, 0.0007, 0], n: 0.9993, c: 0.9997, conf: "64.35", dist: 0.9993, stage: 3, weakest: "urine" },
  { x: [40, 210, 110, 5.6, 65, 1.8, 1.6, 3.8, 16.121], j: [2, 5, 5, 5, 3, 3, 3, 3, 4],
    p: [1, 1, 1, 1, 0.9002, 1, 0.7892, 0.9, 0.979],
    pi: [0, 0, 0, 1, 0.0266], n: 0.9734, c: 0.9867, conf: "72.01", dist: 0.9734, stage: 4, weakest: "urine" },
];

CASES.forEach((c, i) => {
  test(`Case ${i + 1} matches the paper`, () => {
    const readings = Object.fromEntries(IDS.map((id, k) => [id, c.x[k]]));
    near(Model.estimateEgfr(readings.age, readings.weight, readings.creatinine), readings.egfr, "eGFR");
    const r = Model.evaluate(readings);
    assert.deepEqual(r.factors.map((f) => f.j), c.j);
    c.p.forEach((v, k) => near(r.factors[k].possibility, v, `possibility of ${IDS[k]}`));
    c.pi.forEach((v, k) => near(r.possibility[k], v, `possibility of stage ${k + 1}`));
    assert.equal(r.stage, c.stage);
    near(r.necessity[c.stage - 1], c.n, "necessity");
    near(r.combined[c.stage - 1], c.c, "combined");
    near(r.distance, c.dist, "distance");
    assert.equal(r.confidence.toFixed(2), c.conf);
    assert.equal(r.weakest.id, c.weakest);
  });
});

test("Shortcut equals the full max-min over all 1,562,500 combinations", () => {
  const r = Model.evaluate({ age: 34, systolic: 131, diastolic: 73, creatinine: 1.24, weight: 48, water: 1.31, urine: 0.72, albumin: 3.6, egfr: 61 });
  const v = r.factors.map((f) => f.values);
  const best = [0, 0, 0, 0, 0];
  const walk = (d, min) => {
    if (d === 8) return v[8].forEach((m, k) => { best[k] = Math.max(best[k], Math.min(min, m)); });
    for (const m of v[d]) walk(d + 1, Math.min(min, m));
  };
  walk(0, 1);
  best.forEach((b, k) => assert.equal(b, r.raw[k]));
});
