import type { INodeProperties } from 'n8n-workflow';

import { documentIdField, getManyFields, readOperationsFor } from './CommonDescription';

/**
 * `Loan Demand` is exposed read-only.
 *
 * A demand is what the borrower currently owes: it is raised by `Process Loan Demand` when
 * an instalment falls due, and each `Loan Repayment` offsets it following the collection
 * offset sequence configured on the product. `outstanding_amount`, `paid_amount` and
 * `waived_amount` are maintained by that allocation logic.
 *
 * This is the doctype to read for a "who is late" workflow, rather than the loan itself:
 * `Loan.days_past_due` is a single counter, whereas the demands say *what* is overdue —
 * `demand_type` separates `EMI` from `Penalty`, `Charges`, `BPI` and
 * `Additional Interest`.
 *
 * Writing one would raise a claim Frappe never computed, which the next repayment would
 * then allocate against. Read them; let `Process Loan Demand` write them.
 */
export const loanDemandDescription: INodeProperties[] = [
	readOperationsFor('loanDemand', 'loan demand'),
	documentIdField(
		'loanDemand',
		'The Frappe record "name" field. For a loan demand it looks like LM-LD-00001.',
		['get'],
		'LM-LD-00001',
	),
	...getManyFields('loanDemand'),
];
