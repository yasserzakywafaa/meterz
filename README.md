# Metriz

React PWA + Node.js application for quantity surveying and automated Bill of Quantities (BOQ) workflows.

---

## Quick start

- **Client:** `cd client && yarn install && yarn start`
- **Server:** `cd server && yarn install && yarn start:watch`

---

## Features

- **Projects** – Create and manage construction/tender projects.
- **Quantity Takeoff (QTO)** – Bulk upload drawings; Python pipeline produces quantities that flow into the BOQ.
- **Automated BOQ** – End-to-end QS workflow: project context → AI description mapping → live pricing → budget analysis → tender-ready export. See [BOQ_WORKFLOW.md](./BOQ_WORKFLOW.md) for logic and user journey.
- **Exports** – Single-sheet BOQ (Excel/PDF) or multi-sheet **Tender Pack** (Cover, Summary, BOQ).

---

## User journey (high level)

1. **Create a project** from the dashboard.
2. **Configure project** (Dashboard → Project → **Settings**): location/currency, project type, budget, risk profile, price-source URLs, SMM (e.g. NRM2, CESMM4).
3. **Add resources** (Settings → **Resources**): materials, labor, plant with units and optional price URLs or default rates for pricing.
4. **Quantity takeoff**: upload files in the **Quantity Takeoff** tab; processed quantities populate the BOQ.
5. **BOQ tab**:
   - **Generate descriptions** – AI suggests SMM-compliant descriptions; review and apply.
   - **Fill rates from prices** – Fetches live prices from URLs, maps items to resources, applies rate buildup and contingency; updates BOQ rates/amounts.
   - **Financial summary** – Budget vs total, Pareto (top cost drivers), and optional **value-engineering** AI suggestions.
   - **Export** – Excel (single sheet), **Export Tender Pack (detailed)** (multi-sheet XLSX), or PDF.

Detailed flow and technical notes are in [BOQ_WORKFLOW.md](./BOQ_WORKFLOW.md).
