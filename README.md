# Kidney function check

A web page that estimates kidney disease stage (1 to 5) from nine readings, using the possibilistic method in the paper by Pankaj Srivastava and Seema Maurya, Department of Mathematics, MNNIT Allahabad.

It supports a doctor's diagnosis and does not replace it. Nothing you enter is saved or sent.

## Open it

Open `index.html` in a browser. There is nothing to install, and it works offline.

## Use it

1. Type the readings, or press a rating from 1 to 5 to fill in a typical value for that level.
2. eGFR is calculated from age, weight and creatinine. Type over it to use a lab value.
3. Press **Compute**. Patients 1 to 4 load the four cases from the paper.

## Files

| File | What it does |
|---|---|
| `model.js` | The paper's membership functions and the possibility, necessity and confidence calculation |
| `app.js` | Dials, ratings, scales and the result |
| `styles.css` | Layout, colours and motion |
| `model.test.js` | Checks the calculation against the four published cases |

The stage follows the eGFR label, as in the paper's flowchart and case tables.

## Test

With Node.js installed, run `node --test`.

## Fonts

IBM Plex Sans and IBM Plex Mono, under the SIL Open Font License (`fonts/LICENSE.txt`).
