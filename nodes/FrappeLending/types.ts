/**
 * Mapping from n8n resource to Frappe doctype, and the date typing each doctype expects.
 *
 * Doctype names verified against a live site running Frappe Lending **version-16** (app
 * version 16.3.0), cross-checked with github.com/frappe/lending, directory
 * `lending/loan_management/doctype/`.
 *
 * `Loan Demand` only exists from version-16 onwards: on a version-15 the resource answers
 * "DocType Loan Demand not found". The nine others are present on both versions.
 *
 * Beware of the renames Frappe Lending went through when it was split out of ERPNext:
 * `Loan Type` became **`Loan Product`**, `Loan Security Pledge` became
 * `Loan Security Assignment` and `Loan Security Unpledge` became `Loan Security Release`.
 * Old tutorials and the ERPNext v13 documentation still use the former names, which no
 * longer resolve — `/api/resource/Loan Type` answers 404 on a current site.
 */
export const DOCTYPE_BY_RESOURCE = {
	loan: 'Loan',
	loanApplication: 'Loan Application',
	loanDemand: 'Loan Demand',
	loanDisbursement: 'Loan Disbursement',
	loanInterestAccrual: 'Loan Interest Accrual',
	loanProduct: 'Loan Product',
	loanRepayment: 'Loan Repayment',
	loanRepaymentSchedule: 'Loan Repayment Schedule',
	loanSecurity: 'Loan Security',
	loanWriteOff: 'Loan Write Off',
} as const;

export type FrappeLendingResource = keyof typeof DOCTYPE_BY_RESOURCE;

export function getDoctype(resource: string): string {
	const doctype = DOCTYPE_BY_RESOURCE[resource as FrappeLendingResource];
	if (doctype === undefined) {
		throw new Error(`Resource inconnue : ${resource}`);
	}
	return doctype;
}

/** How Frappe types a given field: a day, or a full timestamp. */
export type DateKind = 'date' | 'datetime';

/**
 * Date typing **per resource**, not global.
 *
 * The Frappe HRMS node gets away with two flat sets of field names because a field name
 * means the same thing everywhere in HRMS. Lending breaks that: the same `fieldname` is a
 * `Date` on one doctype and a `Datetime` on another.
 *
 * - `posting_date` — `Date` on `Loan`, `Loan Application` and `Loan Write Off`, but
 *   `Datetime` on `Loan Repayment`, `Loan Demand`, `Loan Interest Accrual` and
 *   `Loan Repayment Schedule`.
 * - `value_date` — `Datetime` on `Loan Repayment`, `Date` on `Loan Write Off`.
 *
 * Sending `2026-08-15 00:00:00` into a Date column, or a bare `2026-08-15` into a Datetime
 * one, is how you get a silent midnight shift in the interest accrual. Every date field
 * exposed by a description file must therefore appear here, under its own resource.
 */
export const DATE_FIELD_KINDS: Record<FrappeLendingResource, Record<string, DateKind>> = {
	loan: {
		// Parameters of the business methods, not doctype fields — same treatment nonetheless:
		// `lending.api.*` passes them to `getdate()`, which rejects an ISO string with a timezone.
		as_on_date: 'date',
		charge_applicable_date: 'date',
		freeze_date: 'date',
		limit_applicable_end: 'date',
		limit_applicable_start: 'date',
		posting_date: 'date',
		repayment_start_date: 'date',
	},
	loanApplication: {
		posting_date: 'date',
	},
	// Read-only in the node: no field is ever sent, but the map has to exist for the type.
	loanDemand: {},
	loanDisbursement: {
		disbursement_date: 'date',
		reference_date: 'date',
		repayment_start_date: 'date',
	},
	loanInterestAccrual: {},
	loanProduct: {},
	loanRepayment: {
		reference_date: 'date',
		// The only `Datetime` field the node still sends. `posting_date` is one too, but
		// `validate()` overwrites it unconditionally: the node therefore no longer exposes it.
		value_date: 'datetime',
	},
	loanRepaymentSchedule: {
		// Parameter of `lending.api.get_repayment_schedule`, resolved by `getdate()`.
		repayment_start_date: 'date',
	},
	loanSecurity: {},
	loanWriteOff: {
		// Same as `Loan Repayment`: `posting_date` is set by the server, only `value_date` is
		// actually transmitted.
		value_date: 'date',
	},
};
