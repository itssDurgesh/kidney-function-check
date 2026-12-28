(function () {
  "use strict";
  const { FACTORS, fuzzify, estimateEgfr, evaluate } = window.Model;
  const $ = (id) => document.getElementById(id);
  const byId = Object.fromEntries(FACTORS.map((f) => [f.id, f]));

  // ---------- Content ----------
  const BP_COLOURS = ["stage-4", "stage-2", "stage-1", "stage-3", "stage-5"];
  const UI = {
    age: { group: "dials", label: "Age", unit: "years", range: [18, 120],
      dial: { min: 0, max: 100, cuts: [34, 54, 69], colours: ["age-1", "age-2", "age-3", "age-4"] } },
    systolic: { group: "dials", label: "Systolic pressure", unit: "mmHg", range: [50, 280],
      dial: { min: 60, max: 220, cuts: [87.5, 117.5, 132.5, 162.5], colours: BP_COLOURS } },
    diastolic: { group: "dials", label: "Diastolic pressure", unit: "mmHg", range: [30, 180],
      dial: { min: 40, max: 120, cuts: [57.5, 72.5, 82.5, 97.5], colours: BP_COLOURS } },
    // typical: the value filled in when a rating from 1 to 5 is pressed.
    creatinine: { group: "ratings", label: "Serum creatinine", unit: "mg/dL", range: [0.1, 30], typical: [0.1, 0.5, 1, 1.6, 2.5] },
    weight: { group: "ratings", label: "Body weight", unit: "kg", range: [20, 300], typical: [32, 42.5, 57.5, 77.5, 95] },
    water: { group: "ratings", label: "Water intake", unit: "L/day", range: [0, 15], typical: [0.3, 1, 2, 3.6, 5] },
    urine: { group: "ratings", label: "Urine output", unit: "L/day", range: [0, 15], typical: [0.1, 0.5, 1.2, 2.3, 3.5] },
    albumin: { group: "scales", label: "Albumin", unit: "g/dL", range: [0.5, 8],
      scale: { min: 1.5, max: 6.5, cuts: [2.4, 3.5, 4.75, 5.65], colours: ["stage-5", "stage-3", "stage-1", "stage-2", "stage-4"],
        ticks: [2, 3, 4, 5, 6], minor: 0.1, fewTicks: [2, 3, 4, 5, 6], fewMinor: 0.25 } },
    // Drawn from kidney fail to normal, so its labels run in reverse stage order.
    egfr: { group: "scales", label: "eGFR", unit: "mL/min/1.73m²", range: [1, 700], reversed: true,
      scale: { min: 0, max: 120, cuts: [13.5, 32.5, 62.5, 91], colours: ["stage-5", "stage-4", "stage-3", "stage-2", "stage-1"],
        ticks: [0, 15, 30, 45, 60, 75, 90, 105, 120], minor: 3, fewTicks: [0, 30, 60, 90, 120], fewMinor: 5 } },
  };

  // Shortened from Section 2.5 of the paper.
  const STAGES = [
    { summary: "Normal kidney function", symptoms: "No noticeable signs of damage.",
      advice: "Continue a healthy lifestyle and regular monitoring. Medical intervention is not usually needed." },
    { summary: "Early signs of kidney stress", symptoms: "Foamy urine or mildly raised blood pressure may occur.",
      advice: "Lifestyle changes and periodic check-ups, because the condition can progress." },
    { summary: "More significant signs of renal stress",
      symptoms: "Fatigue, mild swelling of the feet or ankles, more frequent urination at night, and weakness linked to early anemia.",
      advice: "Early medical intervention and closer observation, to prevent further deterioration." },
    { summary: "Noticeable impairment in kidney function",
      symptoms: "Swelling in the ankle, nausea, muscle cramps, itchy dry skin, fatigue, frequent urination, shortness of breath, and loss of appetite.",
      advice: "Continuous clinical supervision, medication, and specific dietary changes." },
    { summary: "Severe or near-total loss of kidney function",
      symptoms: "Vomiting, severe itching, marked fluid retention, shortness of breath, confusion, and a clear fall in urine output.",
      advice: "Immediate medical intervention, including consideration for dialysis or transplantation, with continuous monitoring." },
  ];

  // The four published cases. eGFR is left to the calculation.
  const EXAMPLES = [
    { age: 25, systolic: 170, diastolic: 80, creatinine: 7.8, weight: 45, water: 1.2, urine: 0.9, albumin: 3.2 },
    { age: 30, systolic: 130, diastolic: 70, creatinine: 2.1, weight: 48, water: 2.5, urine: 2.2, albumin: 2.9 },
    { age: 70, systolic: 180, diastolic: 70, creatinine: 1.8, weight: 76, water: 2, urine: 1.6, albumin: 3 },
    { age: 40, systolic: 210, diastolic: 110, creatinine: 5.6, weight: 65, water: 1.8, urine: 1.6, albumin: 3.8 },
  ];

  // ---------- Motion ----------
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Once, when the page opens: each needle runs to full scale, then back to its reading, like a gauge being switched on.
  // The delay counts from the first drawing, so a redraw during the sweep carries on from the same point.
  let opened;
  function selfTest(needle, start, end, order) {
    if (calm()) return;
    opened ??= performance.now();
    needle.animate([{ transform: start, opacity: 1 }, { transform: end, opacity: 1, offset: 0.45 }],
      { duration: 1500, delay: opened + order * 110 - performance.now(), easing: "ease-in-out" });
  }
  function countUp(el, to, format) {
    el.textContent = format(to);
    if (calm()) return;
    const begin = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, now - begin) / 700);
      el.textContent = format(to * (1 - (1 - t) ** 3));
      if (t < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- Instruments ----------
  const fix = (n) => n.toFixed(2);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function drawDial(host, d) {
    const full = host.clientWidth >= 264;
    const g = full
      ? { w: 264, h: 150, cx: 132, cy: 128, r: 94, band: 16, tick: 82, needle: 100 }
      : { w: 190, h: 116, cx: 95, cy: 92, r: 80, band: 14, tick: 69, needle: 86 };
    const angle = (v) => Math.PI * (1 - (v - d.min) / (d.max - d.min));
    const at = (v, r) => `${fix(g.cx + r * Math.cos(angle(v)))} ${fix(g.cy - r * Math.sin(angle(v)))}`;
    const edges = [d.min, ...d.cuts, d.max];
    const gap = (d.max - d.min) * 0.004;
    let s = "";
    d.colours.forEach((c, i) => {
      const a = edges[i] + (i ? gap : 0);
      const b = edges[i + 1] - (i < d.colours.length - 1 ? gap : 0);
      s += `<path d="M${at(a, g.r)} A${g.r} ${g.r} 0 0 1 ${at(b, g.r)}" style="fill:none;stroke:var(--${c});stroke-width:${g.band}"/>`;
    });
    const steps = full ? 16 : 8;
    for (let i = 0; i <= steps; i++) {
      const v = d.min + ((d.max - d.min) * i) / steps;
      const major = i % (steps / 4) === 0;
      s += `<path d="M${at(v, g.tick)} L${at(v, g.tick - (major ? 9 : 4))}" style="stroke:var(--control);stroke-width:${major ? 1.5 : 1}"/>`;
      if (!major || (!full && i % steps !== 0)) continue;
      const end = i === 0 || i === steps;
      const half = String(v).length * 3.6;
      const r = 107 + Math.abs(Math.cos(angle(v))) * half + Math.abs(Math.sin(angle(v))) * 7;
      const x = g.cx + (end ? g.r : r) * Math.cos(angle(v));
      const y = end ? g.cy + 14 : g.cy - r * Math.sin(angle(v));
      s += `<text x="${fix(x)}" y="${fix(y)}" text-anchor="middle" dominant-baseline="central">${v}</text>`;
    }
    // Needle drawn pointing left (the minimum) and rotated into place.
    s += `<g class="needle rest" style="transform-origin:${g.cx}px ${g.cy}px"><path d="M${g.cx + 10} ${g.cy - 2.5} L${g.cx - g.needle} ${g.cy - 0.6} V${g.cy + 0.6} L${g.cx + 10} ${g.cy + 2.5} Z"/><circle cx="${g.cx}" cy="${g.cy}" r="7"/></g><circle cx="${g.cx}" cy="${g.cy}" r="2.5" fill="#fff"/>`;
    host.innerHTML = `<svg width="${g.w}" height="${g.h}" viewBox="0 0 ${g.w} ${g.h}" aria-hidden="true">${s}</svg>`;
    const needle = host.querySelector(".needle");
    const turn = (x) => {
      const v = x === null ? d.min : clamp(x, d.min, d.max);
      needle.style.transform = `rotate(${(180 * (v - d.min)) / (d.max - d.min)}deg)`;
      needle.classList.toggle("rest", x === null);
    };
    turn.selfTest = (order) => selfTest(needle, "rotate(0deg)", "rotate(180deg)", order);
    return turn;
  }

  function drawScale(host, d, names) {
    const w = Math.floor(host.clientWidth);
    const wide = w >= 560;
    const pos = (v) => ((v - d.min) / (d.max - d.min)) * w;
    const edges = [d.min, ...d.cuts, d.max];
    const ticks = wide ? d.ticks : d.fewTicks;
    const minor = wide ? d.minor : d.fewMinor;
    let s = "";
    d.colours.forEach((c, i) => {
      const a = pos(edges[i]) + (i ? 1 : 0);
      const b = pos(edges[i + 1]) - (i < d.colours.length - 1 ? 1 : 0);
      s += `<rect x="${fix(a)}" y="14" width="${fix(b - a)}" height="14" style="fill:var(--${c})"/>`;
      if (wide) s += `<text class="name" x="${fix((a + b) / 2)}" y="72" text-anchor="middle" dominant-baseline="central">${names[i]}</text>`;
    });
    const count = Math.round((d.max - d.min) / minor);
    for (let i = 0; i <= count; i++) {
      const v = d.min + i * minor;
      const major = ticks.some((t) => Math.abs(t - v) < 1e-6);
      s += `<path d="M${fix(clamp(pos(v), 0.75, w - 0.75))} 31 v${major ? 9 : 4}" style="stroke:var(--control);stroke-width:${major ? 1.5 : 1}"/>`;
    }
    for (const t of ticks) {
      const anchor = t === d.min ? "start" : t === d.max ? "end" : "middle";
      s += `<text x="${fix(pos(t))}" y="50" text-anchor="${anchor}" dominant-baseline="central">${t}</text>`;
    }
    s += `<path class="needle rest" d="M-3.5 0 H3.5 L0.6 32 H-0.6 Z"/>`;
    const h = wide ? 82 : 60;
    host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${s}</svg>`;
    const needle = host.querySelector(".needle");
    const labels = host.querySelectorAll(".name");
    const slide = (x, active) => {
      needle.style.transform = `translateX(${fix(pos(x === null ? d.min : clamp(x, d.min, d.max)))}px)`;
      needle.classList.toggle("rest", x === null);
      labels.forEach((el, i) => el.classList.toggle("on", i === active));
    };
    slide.selfTest = (order) => selfTest(needle, "translateX(0px)", `translateX(${w}px)`, order);
    return slide;
  }

  const LAMPS = {
    0: ["#EEF1F2", "#C9D0D4", "#A9B3B9", "#8C979E", "#66727A"],
    1: ["#A8DDB5", "#4FA868", "#2F7D48", "#1F5A33", "#17452A"],
    2: ["#DDEB97", "#AFC44A", "#869A2B", "#62721C", "#4B5815"],
    3: ["#FFD873", "#EDB43A", "#CF9120", "#A87212", "#7A530C"],
    4: ["#FFB98A", "#E07A38", "#B95B20", "#8E4215", "#6B310F"],
    5: ["#F59A90", "#C94A40", "#9C2C26", "#741D19", "#571512"],
  };
  const lamp = (stage) => {
    const c = LAMPS[stage];
    return `<svg class="lamp" width="184" height="184" viewBox="0 0 184 184" aria-hidden="true"><defs>
      <linearGradient id="l-bezel" x2="0" y2="1"><stop stop-color="#F4F6F7"/><stop offset=".5" stop-color="#C4CBD0"/><stop offset="1" stop-color="#8C969D"/></linearGradient>
      <linearGradient id="l-ring" x2="0" y2="1"><stop stop-color="#7E888F"/><stop offset="1" stop-color="#E3E7E9"/></linearGradient>
      <radialGradient id="l-glass" gradientUnits="userSpaceOnUse" cx="92" cy="112" r="84"><stop stop-color="${c[0]}"/><stop offset=".5" stop-color="${c[1]}"/><stop offset=".85" stop-color="${c[2]}"/><stop offset="1" stop-color="${c[3]}"/></radialGradient>
      <linearGradient id="l-shine" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
      <circle cx="92" cy="92" r="90" fill="url(#l-bezel)" stroke="#7E888F"/><circle cx="92" cy="92" r="77" fill="url(#l-ring)"/>
      <circle cx="92" cy="92" r="70" fill="${LAMPS[0][2]}"/><circle class="glass" cx="92" cy="92" r="70" fill="url(#l-glass)" stroke="${c[4]}" stroke-width="1.5"/><ellipse cx="92" cy="60" rx="48" ry="28" fill="url(#l-shine)"/></svg>`;
  };

  // ---------- Build the form ----------
  const fieldHtml = (id, u) => `
    <div class="field" id="f-${id}">
      <label for="${id}">${u.label}</label>
      <div class="box"><input id="${id}" name="${id}" type="text" inputmode="decimal" autocomplete="off" aria-describedby="${id}-unit ${id}-readout ${id}-error"><span id="${id}-unit">${u.unit}</span></div>
      <p class="error" id="${id}-error" hidden></p>
    </div>`;
  const readoutHtml = (id) => `<p class="readout" id="${id}-readout"></p>`;

  for (const [id, u] of Object.entries(UI)) {
    const el = document.createElement("div");
    if (u.group === "ratings") {
      el.className = "rating";
      el.innerHTML = fieldHtml(id, u) + readoutHtml(id) +
        `<div class="ladder" id="${id}-ladder" role="group" aria-label="${u.label} rating">${byId[id].labels.map((l, i) => `<button type="button" aria-pressed="false" aria-label="${i + 1} ${l}"><i>${i + 1}</i><b>${l}</b><span></span></button>`).join("")}</div>`;
    } else {
      el.className = u.group === "dials" ? "dial-factor" : "scale-factor";
      const parts = [`<div class="instrument" id="${id}-instrument"></div>`, readoutHtml(id)];
      el.innerHTML = fieldHtml(id, u) + (u.group === "dials" ? parts : parts.reverse()).join("");
    }
    $(u.group).append(el);
  }
  $("examples").innerHTML = EXAMPLES.map((_, i) => `<button type="button" aria-pressed="false">Patient ${i + 1}</button>`).join("");
  const exampleButtons = [...$("examples").children];

  // ---------- State ----------
  const move = {}; // id -> function that moves that instrument's needle
  let egfrTyped = false;
  let computed = false;

  const parse = (id) => {
    const text = $(id).value.trim().replace(",", ".");
    return /^\d*\.?\d+$|^\d+\.$/.test(text) ? Number(text) : null;
  };
  const inRange = (id, v) => v !== null && v >= UI[id].range[0] && v <= UI[id].range[1];

  function calculatedEgfr() {
    const [age, weight, creatinine] = ["age", "weight", "creatinine"].map((id) => (inRange(id, parse(id)) ? parse(id) : null));
    return age && weight && creatinine ? estimateEgfr(age, weight, creatinine) : null;
  }
  // The unrounded calculated value is used unless the person typed their own.
  const reading = (id) => (id === "egfr" && !egfrTyped ? calculatedEgfr() : parse(id));

  function problem(id) {
    const { label, range, unit } = UI[id];
    const v = reading(id);
    if (id === "egfr" && !egfrTyped && v === null) return "Needs age, weight and creatinine, or a lab value";
    if ($(id).value.trim() === "") return `Enter ${label === "eGFR" ? label : label.toLowerCase()}`;
    if (!inRange(id, v)) return `Enter a number from ${range[0]} to ${range[1]} ${unit}`;
    if (id === "diastolic" && inRange("systolic", parse("systolic")) && v >= parse("systolic")) return "Must be lower than systolic pressure";
    return "";
  }
  function showError(id, message) {
    $(`f-${id}`).classList.toggle("invalid", !!message);
    $(id).setAttribute("aria-invalid", String(!!message));
    $(`${id}-error`).textContent = message;
    $(`${id}-error`).hidden = !message;
  }

  // ---------- Live update of one factor ----------
  function refresh(id) {
    const v = reading(id);
    const f = inRange(id, v) ? fuzzify(id, v) : null;
    $(`${id}-readout`).innerHTML = f ? `<b>${f.label}</b> <span>${f.possibility.toFixed(4)}</span>` : "";
    if (UI[id].group === "ratings") {
      [...$(`${id}-ladder`).children].forEach((button, i) => {
        const m = f ? f.values[i] : 0;
        button.setAttribute("aria-pressed", String(!!f && f.j === i + 1));
        button.style.setProperty("--m", m);
        button.lastElementChild.textContent = m >= 0.005 ? m.toFixed(4) : "";
      });
    } else if (move[id]) {
      move[id](f ? v : null, f ? (UI[id].reversed ? 5 - f.j : f.j - 1) : -1);
    }
  }
  function refreshEgfr() {
    const calc = calculatedEgfr();
    if (!egfrTyped) $("egfr").value = calc === null ? "" : calc.toFixed(2);
    $("egfr-note-text").textContent = egfrTyped
      ? "Using the eGFR you typed."
      : "eGFR is calculated from age, weight and creatinine. Type over it to use a lab value.";
    $("egfr-reset").hidden = !egfrTyped || calc === null;
    if (calc !== null) $("egfr-reset").textContent = `Use the calculated ${calc.toFixed(2)}`;
    refresh("egfr");
  }

  // ---------- Result ----------
  function showEmpty() {
    computed = false;
    $("result").classList.remove("is-stale");
    $("result").innerHTML = `<div class="stage empty">${lamp(0)}<h2>No result yet</h2><p>Fill in the nine readings and press Compute, or try one of the four example patients.</p></div>`;
  }
  function markStale() {
    exampleButtons.forEach((b) => b.setAttribute("aria-pressed", "false"));
    if (!computed || $("result").classList.contains("is-stale")) return;
    $("result").classList.add("is-stale");
    $("result").insertAdjacentHTML("afterbegin", `<div class="stale" role="status">Readings have changed. Press Compute to update.</div>`);
  }
  function weakestText(r) {
    const f = r.weakest;
    const { labels } = byId[f.id];
    const next = f.values.map((_, i) => i).filter((i) => i !== f.j - 1).sort((a, b) => f.values[b] - f.values[a])[0];
    const share = f.values[next];
    const amount = `${f.x} ${UI[f.id].unit}`;
    const fit = share >= 0.005 ? `${amount} is mostly ${f.label} but partly ${labels[next]} (${share.toFixed(4)}).` : `${amount} fits ${f.label}.`;
    const limits = f.possibility < r.factors[8].possibility;
    return limits ? `${fit} It limits how certain this result can be.` : fit;
  }
  function showResult(r) {
    computed = true;
    const s = STAGES[r.stage - 1];
    const tied = r.distance < 0.00005;
    const rival = r.combined[r.runnerUp - 1] >= 0.00005;
    const near = tied ? `Stage ${r.stage} and Stage ${r.runnerUp} fit equally well` : rival ? `Next closest is Stage ${r.runnerUp}` : "No other stage fits";
    const rows = r.combined.map((c, k) => `
      <tr role="row"${k + 1 === r.stage ? ' class="on"' : ""} style="--m:${c};--c:var(--stage-${k + 1})"><th role="rowheader" scope="row">${k + 1}</th>${[r.possibility[k], r.necessity[k], c].map((v) => `<td role="cell">${v.toFixed(4)}</td>`).join("")}</tr>`).join("");
    $("result").classList.remove("is-stale");
    $("result").innerHTML = `
      <div class="stage">${lamp(r.stage)}<h2 id="stage-heading" tabindex="-1">Stage ${r.stage}</h2><p>${s.summary}</p></div>
      <div><dl>
        <div class="measure main"><dt>Distance to next stage<small>${near}</small></dt><dd>${r.distance.toFixed(4)}</dd></div>
        <div class="measure"><dt>Confidence in diagnosis</dt><dd>${r.confidence.toFixed(2)}%</dd></div></dl></div>
      <div><table role="table" aria-label="Measures for all five stages"><thead role="rowgroup"><tr role="row">${["Stage", "Possibility", "Necessity", "Combined"].map((h) => `<th role="columnheader" scope="col">${h}</th>`).join("")}</tr></thead><tbody role="rowgroup">${rows}</tbody></table></div>
      <div class="note"><h3>Weakest reading: ${UI[r.weakest.id].label.toLowerCase()} <span>${r.weakest.possibility.toFixed(4)}</span></h3><p>${weakestText(r)}</p></div>
      <div class="note"><h3>Possible symptoms at Stage ${r.stage}</h3><p>${s.symptoms}</p></div>
      <div class="note"><h3>What the paper recommends</h3><p>${s.advice}</p></div>`;
    const [distance, confidence] = $("result").querySelectorAll("dd");
    countUp(distance, r.distance, (v) => v.toFixed(4));
    countUp(confidence, r.confidence, (v) => `${v.toFixed(2)}%`);
    $("announce").textContent = `Stage ${r.stage}. ${near}. Distance ${r.distance.toFixed(4)}, confidence ${r.confidence.toFixed(2)} percent.`;
  }

  function compute() {
    const bad = FACTORS.map((f) => f.id).filter((id) => {
      const message = problem(id);
      showError(id, message);
      return message;
    });
    if (bad.length) {
      $(bad[0]).focus();
      return false;
    }
    showResult(evaluate(Object.fromEntries(FACTORS.map((f) => [f.id, reading(f.id)]))));
    return true;
  }
  function revealResult() {
    const box = $("stage-heading").getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) {
      $("result").scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
    }
    $("stage-heading").focus({ preventScroll: true });
  }

  // ---------- Events ----------
  const form = $("readings");
  form.addEventListener("input", ({ target }) => {
    const id = target.id;
    if (id === "egfr") egfrTyped = true;
    if ($(`f-${id}`).classList.contains("invalid") && !problem(id)) showError(id, "");
    refresh(id);
    refreshEgfr();
    if (!problem("egfr")) showError("egfr", "");
    markStale();
  });
  form.addEventListener("change", ({ target }) => {
    if (target.id === "egfr" && target.value.trim() === "") {
      egfrTyped = false;
      refreshEgfr();
    }
    if (target.value.trim() !== "") showError(target.id, problem(target.id));
    if (target.id === "systolic" && $("diastolic").value.trim() !== "") showError("diastolic", problem("diastolic"));
  });
  $("ratings").addEventListener("click", ({ target }) => {
    const button = target.closest(".ladder button");
    if (!button) return;
    const id = button.parentElement.id.replace("-ladder", "");
    $(id).value = UI[id].typical[[...button.parentElement.children].indexOf(button)];
    $(id).dispatchEvent(new Event("input", { bubbles: true }));
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (compute()) revealResult();
  });
  $("egfr-reset").addEventListener("click", () => {
    egfrTyped = false;
    showError("egfr", "");
    refreshEgfr();
    markStale();
    $("egfr").focus();
  });
  function fill(values) {
    egfrTyped = false;
    for (const id of Object.keys(UI)) {
      $(id).value = values[id] ?? "";
      showError(id, "");
      refresh(id);
    }
    refreshEgfr();
  }
  $("clear").addEventListener("click", () => {
    fill({});
    exampleButtons.forEach((b) => b.setAttribute("aria-pressed", "false"));
    showEmpty();
    $("announce").textContent = "";
    $("age").focus();
  });
  exampleButtons.forEach((button, i) => button.addEventListener("click", () => {
    fill(EXAMPLES[i]);
    compute();
    exampleButtons.forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  }));

  // ---------- Draw instruments to fit, and again when their width changes ----------
  const observer = new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const id = target.id.replace("-instrument", "");
      const { dial, scale, reversed } = UI[id];
      const names = byId[id].labels;
      move[id] = dial ? drawDial(target, dial) : drawScale(target, scale, reversed ? [...names].reverse() : names);
      refresh(id);
      move[id].selfTest(Object.keys(move).indexOf(id));
    }
  });
  Object.keys(UI).filter((id) => UI[id].group !== "ratings").forEach((id) => observer.observe($(`${id}-instrument`)));

  showEmpty();
  refreshEgfr();
})();
