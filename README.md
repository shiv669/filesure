# FileSure — Company Filings Report

A static web application that turns raw Indian corporate filing records into a clear, year-by-year financial report for business owners, chartered accountants, and lawyers. Built without a backend, database, authentication, or LLM calls.

- **Original source dataset**: `https://careers.filesure.in/public/data/filings.json` (bundled unchanged in `src/data/filings.json`)
- **Public deployment URL**: _Add verified Vercel URL here after deployment_

---

## Stack & Architecture

- **Stack**: Vite, React 19, TypeScript, plain CSS, Recharts, Vitest
- **Static architecture**: All parsing, reconciliation, anomaly detection, and narrative generation run deterministically in the browser. Uploaded JSON files never leave the user's device.

```text
raw JSON
  → src/domain/parse.ts       validates root & records, strict ISO/DD-MM-YYYY dates, base-10 INR scaling
  → src/domain/reconcile.ts   deduplication, explicit revision selection, conflict detection, loan matching
  → src/domain/story.ts       Indian April–March FY grouping, gap years, anomaly detection, view model
  → src/domain/format.ts      en-IN INR formatting, compact axis units, FY/date/percentage formatting
  → src/components/*          presentational editorial report UI (no financial logic or hardcoded values)
```

Pure domain types live in `src/domain/types.ts` with a strict `kind` discriminator so TypeScript narrows known forms and keeps unknown forms safely typed as `unknown`.

---

## Local Commands

```powershell
npm install      # install dependencies
npm run dev      # start local development server
npm test         # run Vitest unit and fixture tests
npm run lint     # run ESLint
npm run build    # run TypeScript check (tsc -b) and Vite production build
npm run preview  # preview the production dist/ build locally
```

---

## Data Processing & Reconciliation Policies

- **Financial year vs filing date**: `Accounts` and `Annual return` records are grouped by `financial_year` (Indian April–March cycle), not by calendar filing date. Events without a `financial_year` are placed in the Indian FY of their filing date, while every event displays its actual `filed` date.
- **Units & exact scaling**: `rupees` (`×1`), `lakhs` (`×100,000`), and `crores` (`×10,000,000`) are converted by base-10 decimal shifting to avoid IEEE-754 noise (e.g., `19.83` lakhs → exact `1983000`) while preserving legitimate fractional INR amounts without silent rounding.
- **Deduplication & conflicts**: Identical normalized payloads sharing an ID collapse into one canonical record while preserving all raw source indices. Conflicting payloads sharing an ID are never merged or silently chosen; affected years remain `disputed`.
- **Revisions**: Only an explicitly positive revision marker (e.g., `Revised`, `Restated`, `Amended`; negated notes such as `"Not revised"` are rejected) with a strictly later filing date supersedes earlier unrevised accounts. Multiple contradictory revisions remain `disputed`.
- **Missing ≠ zero**: Years without `Accounts` between observed FYs are preserved as `null` gaps, never `0`. Explicit numeric `0` renders as `₹0`.
- **Negative profits**: Losses are legitimate financial outcomes and render below the zero baseline on the profit chart. Negative revenue is rejected.
- **Loan matching**: Matched by normalized lender and amount. Multiple registrations/repayments sharing the same lender and amount are flagged as `ambiguous` rather than paired arbitrarily.
- **Order independence**: Deduplication, revision selection, loan matching, and anomaly detection do not depend on input array order.

---

## Dataset Issues Found (`src/data/filings.json`)

The bundled fictional dataset (`Tarangini Packaging Private Limited`) contains **19 raw records**, **18 distinct IDs**, **9 Indian financial years (`2016-17` to `2024-25`)**, and **8 resolved accounts years**:

| Issue | Filing ID(s) | Handling |
| --- | --- | --- |
| Non-ISO date (`29/10/2019`) | `S1081` | Normalized to `2019-10-29` with calendar validation; logged as resolved. |
| Duplicate filing ID | `S1081` (×2) | Semantically identical after date normalization; collapsed to one canonical record with both raw indices retained. |
| Mixed currency units | `S1014` (rupees), `S1042`/`S1081`/`S1129`/`S1166`/`S1171`/`S1239`/`S1266` (lakhs), `S1204` (crores) | Converted to INR internally; raw values and units preserved in technical evidence. |
| Revised accounts | `S1166` → `S1171` (`FY 2021-22`) | `S1171` (`2022-12-15`, `note: "Revised"`) selected (`₹4,12,90,000` revenue / `₹29,80,000` profit); `S1166` retained in revision history. |
| Missing accounts year | `FY 2020-21` (events `S1130`, `S1131`) | Preserved as an explicit unknown gap, not zero. No claim of legal noncompliance is made. |
| Contradictory loan chronology | `S1190` (`2019-06-30`) vs `S1102` (`2020-01-20`) | Flagged as `invalid_sequence` (repayment precedes matching registration). Dates are not altered and no claim is made on whether debt is open or repaid. |
| Suspicious dip & rebound | `S1239` (`FY 2023-24`: `8.91` lakhs revenue, `0.77` lakhs profit) | Preserved as reported (`₹8,91,000` / `₹77,000`) and flagged in amber without flagging recovery year `S1266` (`FY 2024-25`) as a second error. |
| Same-day director changes | `S1130`, `S1131` (`2020-12-02`) | Shown as two separate facts in `FY 2020-21` with no assumed causal link. |

### Why suspicious figures are preserved, not corrected
In `FY 2023-24` (`S1239`), revenue drops **-98.6%** from `FY 2022-23` (`₹6,38,00,000`) and rebounds **+12,521.8%** to `FY 2024-25` (`₹11,24,60,000`), with profit showing a matching ~100× dip and rebound. Although `crores` vs `lakhs` is a plausible hypothesis, the source does not prove it is a unit typo. Silently multiplying by 100 would fabricate audited figures. The report keeps the exact reported amounts, marks them questionable in amber, and footnotes the affected YoY% comparison.

---

## Local JSON Import & Reset

- Click **Import JSON** in the report header to load any local JSON file matching the `{ company, filings: [...] }` schema.
- Enforces a **5 MB** local file size limit, rejects empty/malformed/invalid root files while retaining the last valid report, and preserves valid records when individual entries fail validation.
- Click **Reset to demo** to restore the bundled dataset.

---

## Verification & Known Limitations

- **Verified via terminal** (exact run provided in build log):
  - `npm test` — 4 test files passed, **27/27 tests passed**
  - `npm run lint` — passed with no errors
  - `npm run build` — `tsc -b && vite build` succeeded (313 ms; Vite prints a chunk-size advisory for the Recharts bundle at 688 kB minified / 199.7 kB gzip)
- **Known limitations**:
  - Manual browser responsive verification across `360`, `390`, `768`, `1024`, and `1440 px` must be confirmed on the live/local site.
  - Loan matching pairs by lender + amount because the source schema has no unique loan reference IDs.
  - Gap-year expansion is capped at 50 years to prevent extreme/malformed FY spans from allocating excessive blank rows.
  - Exact INR financial table starts collapsed inside a disclosure control to keep the default report concise; click to expand all exact values.

---

## AI Conversation Exports

Original unedited AI conversation exports belong in `ai-chats/` (added manually by the author). `logs.txt` records the build plan and appended prompts, and is not a substitute for the original exports.
