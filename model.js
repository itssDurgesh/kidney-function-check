// Possibilistic kidney-stage model.
// Srivastava and Maurya, "Design and Development of an Intelligent Diagnostic System
// for Detecting the Current Status of Kidney Functioning". Tables 1 to 3, Steps 1 to 4.
(function (root) {
  "use strict";

  const FIVE = ["Very low", "Low", "Normal", "High", "Very high"];
  const BP = ["Very low", "Low", "Medium", "High", "Very high"];

  // sets: [q, p] is sigmf, [q1, p1, q2, p2] is psigmf, in the order of `labels`.
  const FACTORS = [
    { id: "age", labels: ["Young", "Mid aged", "Old", "Very old"],
      sets: [[-2.2, 34], [2.2, 34, -2.2, 54], [2.2, 54, -2.2, 69], [2.2, 69]] },
    { id: "systolic", labels: BP,
      sets: [[-0.88, 87.5], [0.88, 87.5, -0.88, 117.5], [0.88, 117.5, -0.88, 132.5], [0.88, 132.5, -0.88, 162.5], [0.88, 162.5]] },
    { id: "diastolic", labels: BP,
      sets: [[-0.88, 57.5], [0.88, 57.5, -0.88, 72.5], [0.88, 72.5, -0.88, 82.5], [0.88, 82.5, -0.88, 97.5], [0.88, 97.5]] },
    { id: "creatinine", labels: FIVE,
      sets: [[-22, 0.3], [22, 0.3, -14.6667, 0.75], [14.6667, 0.75, -44, 1.25], [44, 1.25, -22, 1.9], [22, 1.9]] },
    { id: "weight", labels: FIVE,
      sets: [[-0.88, 37.5], [0.88, 37.5, -0.88, 47.5], [0.88, 47.5, -0.88, 67.5], [0.88, 67.5, -0.88, 87.5], [0.88, 87.5]] },
    { id: "water", labels: FIVE,
      sets: [[-8.8, 0.75], [8.8, 0.75, -22, 1.3], [22, 1.3, -11, 2.8], [11, 2.8, -14.6667, 4.35], [14.6667, 4.35]] },
    { id: "urine", labels: FIVE,
      sets: [[-44, 0.25], [44, 0.25, -22, 0.7], [22, 0.7, -8.8, 1.75], [8.8, 1.75, -22, 2.9], [22, 2.9]] },
    { id: "albumin", labels: FIVE,
      sets: [[-22, 2.4], [22, 2.4, -7.3333, 3.5], [7.3333, 3.5, -8.8, 4.75], [8.8, 4.75, -14.6667, 5.65], [14.6667, 5.65]] },
    // eGFR label k is kidney stage k.
    { id: "egfr", labels: ["Normal", "Below normal", "Severe", "Very severe", "Kidney fail"],
      sets: [[2.2, 91], [0.88, 62.5, -2.2, 91], [0.88, 32.5, -0.88, 62.5], [1.4667, 13.5, -0.88, 32.5], [-1.4667, 13.5]] },
  ];
  const BY_ID = Object.fromEntries(FACTORS.map((f) => [f.id, f]));

  const sigmoid = (x, q, p) => 1 / (1 + Math.exp(-q * (x - p)));
  const membership = (x, s) => sigmoid(x, s[0], s[1]) * (s.length === 4 ? sigmoid(x, s[2], s[3]) : 1);

  // Steps 1 to 3: memberships, dominant label j (1-based) and its possibility.
  function fuzzify(id, x) {
    const factor = BY_ID[id];
    const values = factor.sets.map((s) => membership(x, s));
    const top = Math.max(...values);
    const index = values.indexOf(top);
    return { id, x, values, j: index + 1, label: factor.labels[index], possibility: top };
  }

  // Cockcroft-Gault, as used for all four cases in the paper (no sex factor).
  const estimateEgfr = (age, weight, creatinine) => ((140 - age) * weight) / (72 * creatinine);

  // Step 4. The stage of a combination is its eGFR label, as in the flowchart and case tables.
  function evaluate(readings) {
    const factors = FACTORS.map((f) => fuzzify(f.id, readings[f.id]));
    const egfr = factors[8];
    const weakest = factors.slice(0, 8).reduce((a, b) => (b.possibility < a.possibility ? b : a));

    // For a fixed eGFR label, the max-min over all combinations is reached at the
    // dominant labels of the other eight factors.
    const raw = egfr.values.map((v) => Math.min(weakest.possibility, v));
    const max = Math.max(...raw);
    const possibility = raw.map((v) => v / max);
    const necessity = possibility.map((_, k) => 1 - Math.max(...possibility.filter((_, i) => i !== k)));
    const combined = possibility.map((v, k) => (v + necessity[k]) / 2);

    const order = combined.map((_, k) => k).sort((a, b) => combined[b] - combined[a]);
    return {
      factors, weakest, raw, possibility, necessity, combined,
      stage: order[0] + 1,
      runnerUp: order[1] + 1,
      distance: combined[order[0]] - combined[order[1]],
      confidence: factors.reduce((sum, f) => sum + f.j * f.possibility, 0) / 0.44,
    };
  }

  const Model = { FACTORS, fuzzify, estimateEgfr, evaluate };
  if (typeof module !== "undefined") module.exports = Model;
  else root.Model = Model;
})(this);
