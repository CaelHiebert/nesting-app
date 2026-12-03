# Metalium Structural Steel Nesting App — Build Plan

**Owner:** Enrique (COO)
**Builder:** Cael / AI Department
**Stack:** Next.js on Vercel, Supabase (Postgres + Auth), Odoo API
**Status:** Plan v1, 27 Nov 2026. Business rules agreed; technical decisions left to the AI department are marked **[AI DEPT]**.

---

## 1. Purpose

1. **Log exactly how much structural steel we consume**: planned, theoretical and actual, per batch and per profile.
2. **Nest every weekly cutting batch** so we use the least raw material.
3. **Decide per part whether to cut whole bundles** on the bandsaw, based on monthly consumption.
4. **Kill the leftover problem**: every usable remnant is either filled with useful parts or tracked in inventory and used first next time.
5. **Give the warehouse an exact release list**: new bars and existing remnants, by location.
6. **Give operators a visual cut plan on a tablet** and capture what actually happened.

The app replaces the current PDF cut sheets (Sierra Cinta / Pendulo / Metalera) and the "MATERIAL" summary page. That summary is a straight linear sum (for example "CANAL 3 = 102.64 bars"), with no kerf, trim or leftovers.

---

## 2. Users

| Role | Device | Does |
|---|---|---|
| Planning / Nesting | PC | Imports batch, runs nesting, adjusts, approves, issues release list |
| Operator (per machine) | Tablet at the saw | Sees cut plan, confirms bars, reports remnants and scrap |
| Warehouse | PC or tablet | Sees release list, issues material in Odoo and physically |
| Admin | PC | Maintains material master, machine settings, rules |

- The interface is bilingual (Spanish / English) with a toggle per user.
- **[AI DEPT]** Add this to the existing internal app and reuse its users and auth.
- Planning approves the final plan. Every manual change is logged with user, time, old value and new value, for ISO 9001 traceability.

---

## 3. Machines and cutting rules

| Machine | Spanish name | Profiles (typical) | Kerf | Bundle cutting |
|---|---|---|---|---|
| Bandsaw | SIERRA CINTA | Channel, IPR, IPC, PTR, Tubo 8", heavy round, solera 1x4 | 1/8" (0.125) | Yes, decided per part (section 6) |
| Pendulum saw | PENDULO | Small pipe (1/2"–1" ced 30/40/80), 1/4" round | 1/8" (0.125) **(confirm)** | No: open bundle, cut only what's needed |
| Ironworker | METALERA | Angle, solera (flat bar), round/varilla up to 1/2" | 0 | No: cut only what's needed |

All kerf values are **editable per machine** in settings.

**Trim (mill end):**
- On the bandsaw, the trim goes at the end of the bar when possible.
- The optimizer reserves a configurable trim allowance per profile (default 0.25", editable) and places it at the end of the bar.
- The last piece is cut so that remnant and trim end up together.

**Second operations (Operacion 2#):**
- DOBLADORA, DOBLADORA BARRAS, PRENSA, PLASMA M. and CORTE C/GRADOS do **not** affect nesting.
- "Largo" is already the developed or final straight length.
- CORTE C/GRADOS is shown to the operator as a note ("cut at angle"). No angle geometry is needed.

---

## 4. Data sources

### 4.1 Batch input (weekly)

The batch comes from Odoo replenishment as a work order (example: WO 26-08171, "Orden Completa").

**Per line:**

| Field | Example | Meaning |
|---|---|---|
| Numero de parte | GN-B96 | Part number |
| Tipo de material | IPC 3 X 2 1/4 DE 4.32 KG/M | Profile, as written on the cut sheet |
| Operacion 2# | DOBLADORA | Second operation, note only |
| C.D.A. | HL2 | **Código de Almacén**, where the cut part goes; written on each part |
| Odoo | TH02453 | Cutting MO / work-order reference for that part |
| Largo | 93.25 | Length in **inches** |
| Cant. | 536 | Quantity required |

- **[AI DEPT]** Pull this via the Odoo API (preferred). PDF or Excel/CSV export are also possible fallbacks.
- No write-back to Odoo in v1 (section 12).

### 4.2 Monthly consumption list

Enrique provides and updates this every month. The app **reads the latest version on every run**.

The sample file is `parts_consumption_2026-10-27_2026-11-26.csv`: 253 rows, 205 cut parts (Units) and 48 raw materials (kg), over a 30-day window.

Columns the app uses:

| Column | Use |
|---|---|
| `code`, `odoo_product_id`, `sheet_code` | Join to the part / batch line (`sheet_code` = part number, `cutting_mo` = TH code) |
| `list_section` | `cut_part` or `raw_material` |
| `avg_per_week` | **Main demand driver** (= qty_consumed / weeks in window) |
| `on_hand` | Current stock of the cut part or raw material |
| `machines` | Which machine cuts it |
| `sheet_length_in` | Part length (inches), used to cross-check the master |
| `qty_scrap`, `qty_inventory_adjustment` | Baseline for the consumption-accuracy KPI |
| `flags`, `match_reason` | Data-quality warnings to show to planning |

- Store each monthly file as a **snapshot** (`consumption_snapshot` with period start/end), so history is kept and demand trends can be seen later.
- **[AI DEPT]** Decide how the file gets in: an upload screen, or a scheduled pull from Odoo using the same query that produced this CSV.

### 4.3 Material master (maintained in the app)

The cut sheet, the material summary and Odoo name the same steel differently. Examples:
- "CANAL 3 DE 5.20 KG/M" vs "CANAL 3 X 5.2 KG/M X 12.20 MTS"
- "CR 1018 - 1/2 DIA" vs "REDONDO 1018 DIA 1/2"
- "VARILLA NEGRA 1/2" vs "REDONDO A36 DIA 1/2"

A **profile master table** is the single source of truth.

**Per profile:**
- profile ID, display name (ES/EN), and all alias strings found on cut sheets
- kg per metre
- default machine
- minimum usable remnant length (editable)
- trim allowance

**Per stock item** (Odoo raw-material product; one profile can have several):
- Odoo product code (e.g. 200101000)
- bar length (6.00 / 6.10 / 8.89 / 12.00 / 12.20 m, etc.)
- kg per bar
- **bars per bundle (editable, differs by material)**
- active or inactive

The CSV already contains most of this mapping (`sheet_description` → raw `code`). Seed the master from it, then let Admin correct it.

---

## 5. Units

- Part lengths arrive in inches. Bar lengths arrive in metres.
- **Store everything internally in inches** (decimal, 4 places) and convert bar lengths on import (1 m = 39.3701").
- Show inches and fractions to operators, for example 65.688 → 65 11/16".
- Weight is always kg, from profile kg/m × length.

---

## 6. Bundle decision (Sierra Cinta only)

Pendulo and Metalera **never** use bundle mode. They cut exactly the batch quantity, plus any leftover-fill extras the planner accepts.

For each bandsaw part, the app works out:

```
weekly_demand     = avg_per_week (latest consumption snapshot)
pcs_per_bar       = how many of this part fit on one bar (after kerf and trim)
pcs_per_bundle    = pcs_per_bar × bars_per_bundle
batch_qty         = quantity in this work order
weeks_if_bundle   = (on_hand + pcs_per_bundle × bundles_needed − batch_qty) / weekly_demand
                    -- weeks of cut-part stock left after this week's consumption
```

### Rule (default; all thresholds editable in settings)

1. If `weekly_demand = 0` (no history), **never bundle**. Cut exactly `batch_qty`.
2. Work out the number of whole bundles to cover `batch_qty`.
3. If the extra pieces left over put `weeks_if_bundle` **≤ MAX_WEEKS_COVER**, cut in **full bundles**.
   - Default MAX_WEEKS_COVER = **3 weeks**: "a couple of weeks of inventory, never run out".
4. Otherwise cut **whole bars only**, rounded up to complete bars. Pieces are still nested with other parts of the same profile.
5. If the batch is large enough that full bundles plus a partial bundle are needed, cut the full bundles in bundle mode and nest the remainder bar-by-bar.

### Bundle mode means identical bars

In bundle mode, every bar in the bundle gets **the same cut pattern**, because the saw cuts the stack at once.

The optimizer looks for the best repeating pattern. That pattern can mix several parts of the same profile, for example 2×GN-B96 + 1×GN-B97 on IPC 3.

### Example (bundle size is hypothetical; real values go in the master)

GN-B96, IPC 3 × 2¼ at 93.25" from 12.00 m (472.44") bars:
- 5 pieces per bar.
- Demand is 521.6 per week, and this batch needs 536 pieces, which is 108 bars.
- With 50 bars per bundle (250 pieces, about 0.5 weeks of demand), cutting 3 bundles (750 pieces) leaves about 214 extra, roughly 0.4 weeks.
- That is inside the limit, so this part is cut in full bundles.

### The planner can override per part

The planner can force bundle or no bundle for any part. The override is logged.

---

## 7. Nesting engine

### 7.1 Problem type

This is a one-dimensional cutting-stock problem, solved per profile, with:
- several stock lengths per profile, including tracked remnants, which are **used first**
- kerf per machine and trim per profile
- bundle mode (identical-pattern groups) on the bandsaw
- pieces may never exceed usable bar length; such a part is flagged as an error

### 7.2 Objective, in priority order

1. Meet every batch quantity. Never cut fewer than required.
2. Use existing remnants before new bars.
3. Minimise the number of new bars (kg of raw material).
4. Minimise **unusable scrap**: leftover below the minimum usable length.
5. Of the usable leftover that remains, prefer **one long remnant** over several short ones.
6. On the bandsaw, prefer fewer distinct patterns (less re-setup), as a tie-breaker only.

### 7.3 Leftover fill (fixes the leftover-stock problem)

After the first nesting pass, for every bar whose leftover is at least the minimum usable length:

1. Look at **all parts in the consumption list with the same profile**, including parts that are not in this batch.
2. Find the combination that best fills the leftover. Rank candidates by:
   - lowest weeks-on-hand first (`on_hand / avg_per_week`)
   - then highest weekly demand
   - skipping any part that would go over MAX_WEEKS_COVER
3. Show these as **suggestions**: "Bar 14: add 2× GN-B84 (13.5") → leftover drops from 31" to 3.6"".
4. The planner accepts or rejects each suggestion, or all of them at once.
5. Accepted extras are marked as **overproduction** (section 9).
6. If no part fits well, the leftover becomes a **tracked remnant** (section 8).

### 7.4 Cut order (output sequence)

1. Remnants first, then new bars.
2. On each bar, longest pieces first, with leftover and trim at the end.
3. Bars with identical patterns are grouped together.
4. Batches are grouped by machine, then profile, then pattern, so the operator changes material as few times as possible.

### 7.5 Implementation notes

- **[AI DEPT]** Suggested approach: pattern generation with an ILP (column generation), for example OR-Tools in Python or HiGHS. Fall back to first-fit-decreasing plus local improvement if the time limit is hit.
- A typical batch is about 250 lines and about 60 profiles, and it will grow. Vercel function timeouts may be too short, so consider a separate worker (Supabase Edge Function, or a small Python service) with a job queue and status polling.
- Results must be **deterministic** for the same inputs, and every run is stored.

---

## 8. Remnant inventory

- Each usable leftover gets a **remnant ID** and a printed or written tag. It records:
  - profile
  - exact length
  - location, using the floor location code (ZONE-BAY-LEVEL)
  - date created
  - source batch and bar
- The optimizer must consider all open remnants of the profile **before** new bars.
- An **aging report** lists remnants older than N weeks (editable), so planning can force them into the next batch.
- Remnants shorter than the minimum usable length are scrap and are logged in kg.

---

## 9. Manual adjustments after the calculation

Planning can change the plan before approval:
- change the quantity of any part, either more (overproduction) or fewer, down to the batch quantity; going below that needs a reason
- force bundle or no bundle per part
- lock a bar or pattern so a re-run keeps it
- swap in a specific remnant
- accept or reject leftover-fill suggestions
- re-run the nesting with the locks kept

Every change is written to an audit table.

**Overproduction list.** Any part cut beyond the WO quantity appears on an overproduction list (part, TH code, extra quantity). Planning uses it to enter the extras into the Odoo work order manually, which is current practice, so Odoo inventory stays correct and replenishment orders less next week.

---

## 10. Outputs

### 10.1 Warehouse release list

Replaces the MATERIAL page. Per machine and profile:

| Field | Note |
|---|---|
| Stock item (Odoo code + name) | e.g. 200101000 CANAL 3 X 5.2 KG/M X 12.20 MTS |
| New bars to release | **Whole bars**, plus number of full bundles where bundle mode applies |
| kg | bars × kg per bar |
| Remnants to use | **Listed separately and clearly**, with remnant ID, length and location, so the warehouse knows to pull these and not new bars |
| Theoretical kg | Sum of part lengths × kg/m, for comparison with the current method |

The warehouse issues the material **in Odoo and physically**, against this list.

### 10.2 Operator cut plan (tablet)

For each machine, in cut order:
- the material (profile and stock item, or remnant ID and location)
- for bundle groups: "cut ×N bars" or "×1 bundle"
- a **2D bar drawing** to scale:
  - each piece as a block labelled with part number, length, C.D.A. and op 2 notes (DOBLADORA, CORTE C/GRADOS…)
  - kerf lines
  - leftover and trim at the end
  - for remnants: the remnant ID to write on it, and where to store it
- C.D.A. for every piece, so the operator writes it on the part

### 10.3 Operator confirmation (actual consumption)

Per bar or bundle group, the operator taps **Done**. They can also report a problem: a short bar, a defect, a mis-cut, or a different remnant length than planned.

This is what gives the **actual** consumption.

---

## 11. Consumption logging and KPIs

For every batch, by profile and machine:

| Metric | Definition |
|---|---|
| Theoretical kg | Σ part length × qty × kg/m |
| Planned kg | Raw bars and remnants planned by the nest |
| Actual kg | From operator confirmations |
| Yield % | Theoretical ÷ actual |
| Scrap kg | Unusable offcuts plus mis-cuts |
| Remnant kg created / consumed | Remnant inventory movement |
| Overproduction | Pieces and kg cut beyond the WO quantity |

There is a dashboard by week and month.

**Baseline to beat:** in the 30-day sample, raw-material inventory adjustments counted as consumption totalled **7,674 kg** (about 3.9% of 194,995 kg consumed). The largest items:
- Angle 3/16 × 2 × 2: 2,877 kg
- Canal 8: 2,608 kg
- PTR 2×2 cal 11: 1,587 kg
- Solera 3/8 × 2½: 602 kg

This is the untracked consumption the app should eliminate.

---

## 12. Odoo integration (v1 scope)

- **Read:** work orders and cut lines, raw-material stock items, on-hand stock, and consumption (or the monthly CSV).
- **Write:** none in v1. Overproduction and warehouse issues are entered in Odoo by people.
- **Future (v2):** write the overproduction quantity to the WO, post scrap and remnant moves, and post the material issue.

---

## 13. Data model (draft — **[AI DEPT]** to refine)

- `machine` (id, name_es, name_en, kerf_in, bundle_capable)
- `profile` (id, name, aliases[], kg_per_m, default_machine, min_remnant_in, trim_in)
- `stock_item` (odoo_code, profile_id, length_in, kg_per_bar, bars_per_bundle, active)
- `part` (part_no, th_code, odoo_product_id, profile_id, length_in, machine_id, cda, op2_note)
- `consumption_snapshot` (id, period_start, period_end, uploaded_by) and `consumption_line` (snapshot_id, part / stock item, avg_per_week, on_hand, qty_scrap, qty_inv_adj, flags)
- `batch` (wo_number, date, status: draft / nested / approved / released / cutting / closed)
- `batch_line` (batch_id, part_id, qty_required, qty_planned, bundle_mode, override_reason)
- `nest_run` (batch_id, settings snapshot, created_at, solver, runtime)
- `nest_bar` (nest_run_id, source: stock_item or remnant, pattern_id, repeat_count, leftover_in, leftover_type)
- `nest_cut` (nest_bar_id, part_id, position, length_in)
- `remnant` (id, profile_id, length_in, location_code, created_from, status, created_at)
- `release_line` (batch_id, stock_item_id or remnant_id, bars, kg)
- `cut_log` (nest_bar_id, operator, timestamp, status, actual_leftover_in, scrap_in, notes)
- `audit_log` (table, row, field, old, new, user, timestamp)
- `settings` (MAX_WEEKS_COVER, default trim, remnant aging weeks, …)

---

## 14. Data-quality checks (show to planning before nesting)

These came up in the sample data:

1. **Stock length mismatch.** PTR 4×3 cal 11 is 8.89 m in Odoo but 12.20 m on the cut sheet. Nesting with the wrong length produces a wrong plan, so length must come from the actual stock item.
2. **Grade mismatch.** The sheet says REDONDO 1018 15/16, but Odoo has 1045 with the same kg/pza. Confirm the correct grade.
3. **Conflicting mapping.** DL-E14.3 (TH02383) matches two Odoo products.
4. **No history.** 17 parts in WO 26-08171 had zero consumption in the window, all from the DL-/DM- families (e.g. DM-A01, DM-D02, DL-D88). These are probably new models, so cut the exact quantity and never bundle.
5. **Quantity far above demand.** Some WO lines are many weeks of demand. The app should warn when `batch_qty / avg_per_week > MAX_WEEKS_COVER` so planning can check the Odoo reorder rule. Examples:
   - DL-F01: 100 pieces ≈ 11 weeks
   - CGT-A035.x / A039.2 / A057.2 / A079.2: 22–27 weeks
   - several C8- parts already have 9–18 weeks on hand and are still in the WO
6. **Duplicate lines** on the PDF extract (e.g. F8-A48, F8-A50, CGT-R11 appear twice). Merge by part number.
7. **Missing master data.** Any profile without bundle size, kg/m or stock length blocks nesting for that profile, with a clear message.

---

## 15. Build phases

**Phase 1: Foundation**
- material master and machine settings, seeded from the CSV and the PDFs
- batch import
- consumption snapshot import
- data-quality screen

**Phase 2: Nesting**
- optimizer with remnants and kerf/trim
- bundle rule
- leftover-fill suggestions
- adjustment screen with audit
- release list

**Phase 3: Floor**
- operator tablet view with 2D bar drawings and confirmations
- remnant tagging and locations

**Phase 4: Measurement**
- consumption dashboards and KPIs
- remnant aging
- overproduction report

**Phase 5 (later)**
- Odoo write-back

**Acceptance test.** Run WO 26-08171 through the app and compare against the current MATERIAL pages:
- bars per profile: today's sheet is a fractional linear sum, while the app gives whole bars plus remnants
- predicted scrap
- leftover-fill suggestions

---

## 16. Open items

| # | Item | Owner |
|---|---|---|
| 1 | Confirm kerf on the pendulum saw: assumed 1/8"; the ironworker is 0 | Enrique |
| 2 | Bars per bundle for each stock item | Enrique / Warehouse |
| 3 | Minimum usable remnant length per profile (suggested starting point: 24" light profiles, 36" heavy) | Enrique |
| 4 | Confirm MAX_WEEKS_COVER default (3 weeks proposed) | Enrique |
| 5 | When 20' and 40' stock of the same profile are both available, which one the optimizer should prefer, or let it choose by yield | Enrique |
| 6 | Remnant tag format and printing (label printer or handwritten) | Enrique / AI Dept |
| 7 | Odoo API endpoints for WOs, stock and consumption | AI Dept |
| 8 | Solver choice and where it runs (Vercel vs worker), and scale limits | AI Dept |
| 9 | Integration into the existing app and roles | AI Dept |
