# CLAUDE.md

All guidance for agents working in this repository lives in [AGENTS.md](AGENTS.md).
Read it before making any change — it is the single source of truth, and this file
is only a pointer to it.

Note: `AGENTS.md` is written in French (the project's working language). Keep it that
way when updating it, and keep this file as a pointer only — do not duplicate its
content here, or the two will drift apart.

Quick orientation, in `AGENTS.md`:

- **Project state** — the package ships one node, `Frappe Lending`, driving
  [Frappe Lending](https://github.com/frappe/lending) (the `lending` app) over Frappe's
  generic REST API. It belongs to a family of sibling npm packages that share the same
  `frappeApi` credential and the same transport layer, each in its own copy — an import
  never crosses an npm package boundary.
- **`docstatus` is the point of this node** — every exposed doctype except `Loan Product`
  and `Loan Security` is submittable, and an accounting document left as a draft does
  nothing: an unsubmitted `Loan Disbursement` moves no money. Hence the `submit` and
  `cancel` operations alongside the CRUD, and the GET re-read before each submission —
  `frappe.client.submit` needs the **whole document**, so that read cannot be skipped.
- **Target version: `version-16`** — tested end to end against Frappe Framework 16.29 /
  Frappe Lending 16.3 / ERPNext 16.30. Four gaps with `version-15` are assumed on the v16
  side: no `Loan Demand`, no `lending.api`, `Loan Application.status` no longer
  `allow_on_submit`, and `value_date` now mandatory on repayments and write-offs.
- **Mandatory fields the schema does not show** — `reqd` is not enough: `Loan Product`
  refuses creation without its four `collection_offset_sequence_*`, validated in Python
  without `reqd`. Conversely `posting_date` is `reqd` but overwritten unconditionally by
  `validate()`, which is why the node does not expose it — a field you cannot write is
  worse than a missing one. Read the site schema, not the GitHub `develop` branch.
- **Doctype renames** — `Loan Type` became **`Loan Product`**, `Loan Security Pledge`
  became `Loan Security Assignment`, `Loan Security Unpledge` became
  `Loan Security Release`. The old names 404, and still linger in the ERPNext v13 docs.
- **Business methods** — four `lending.api` endpoints are exposed as operations (Simulate,
  Get Due Details, Apply Charge, request loan closure); two others are deliberately left
  out. Look for an existing `@frappe.whitelist()` before adding one.
- **Structure** — where nodes, credentials and icons live, and why `package.json` →
  `n8n.nodes` / `n8n.credentials` must be updated alongside any node rename.
- **Commands** — `npm run build` / `lint` / `dev` / `release`. There are no tests
  and no test runner; do not invent `npm test`.
- **Conventions** — Prettier and ESLint setup, TypeScript strictness, and the n8n lint
  rules on alphabetical ordering and `description` punctuation, which are real platform
  constraints rather than style preferences.
- **n8n patterns** — authenticated HTTP helpers, `pairedItem`, `continueOnFail`,
  `NodeOperationError`.
- **Docs and publishing** — the four translated READMEs, and tag-triggered npm
  publishing with provenance.
