import type { INodeProperties } from 'n8n-workflow';

import {
	SUBMITTABLE_DOCUMENT_OPERATIONS,
	documentIdField,
	getManyFields,
	omitFields,
	submittableOperationsFor,
} from './CommonDescription';

/**
 * `Loan Repayment.repayment_type` drives the whole allocation logic in
 * `loan_repayment.py` — a waiver, a capitalisation and a normal instalment post entirely
 * different journal entries for the same `amount_paid`. Left as the full doctype list
 * rather than a curated subset, because narrowing it here would silently make some
 * lending workflows impossible to express.
 */
/**
 * Values of the `repayment_type` Select, read off a live Frappe Lending **version-16** site.
 *
 * Frappe validates a Select against its `options` server-side: offering a value the site does
 * not know is not a silent degradation but a refusal at insert time, once the workflow is
 * fully built. The list therefore has to match the targeted version.
 *
 * A version-15 knows eleven of them: the settlements and advances (`Advance Payment`,
 * `Pre Payment`, `Partial Settlement`, `Full Settlement`, `Loan Closure`, `Charge Payment`,
 * `Security Deposit Adjustment`, `Subsidy Adjustments`, `Write Off Recovery`,
 * `Write Off Settlement`) only arrive in version-16, which drops `Interest Adjustment` on
 * the way.
 */
const REPAYMENT_TYPE_OPTIONS = [
	{ name: 'Advance Payment', value: 'Advance Payment' },
	{ name: 'Charge Payment', value: 'Charge Payment' },
	{ name: 'Charges Capitalization', value: 'Charges Capitalization' },
	{ name: 'Charges Waiver', value: 'Charges Waiver' },
	{ name: 'Full Settlement', value: 'Full Settlement' },
	{ name: 'Interest Capitalization', value: 'Interest Capitalization' },
	{ name: 'Interest Carry Forward', value: 'Interest Carry Forward' },
	{ name: 'Interest Waiver', value: 'Interest Waiver' },
	{ name: 'Loan Closure', value: 'Loan Closure' },
	{ name: 'Normal Repayment', value: 'Normal Repayment' },
	{ name: 'Partial Settlement', value: 'Partial Settlement' },
	{ name: 'Penalty Capitalization', value: 'Penalty Capitalization' },
	{ name: 'Penalty Waiver', value: 'Penalty Waiver' },
	{ name: 'Pre Payment', value: 'Pre Payment' },
	{ name: 'Principal Adjustment', value: 'Principal Adjustment' },
	{ name: 'Principal Capitalization', value: 'Principal Capitalization' },
	{ name: 'Security Deposit Adjustment', value: 'Security Deposit Adjustment' },
	{ name: 'Subsidy Adjustments', value: 'Subsidy Adjustments' },
	{ name: 'Write Off Recovery', value: 'Write Off Recovery' },
	{ name: 'Write Off Settlement', value: 'Write Off Settlement' },
];

/**
 * `Loan Repayment` fields offered on create as well as update.
 *
 * Almost every amount on this doctype is `read_only`: `penalty_amount`,
 * `interest_payable`, `payable_amount`, `payable_principal_amount`,
 * `pending_principal_amount`, `principal_amount_paid`, `total_interest_paid`,
 * `total_penalty_paid`, `total_charges_paid`, `shortfall_amount`, `excess_amount` and the
 * `repayment_details` child table. You supply `amount_paid`; Frappe decides how it splits
 * across demands, following the collection offset sequence configured on the product.
 * Sending your own split would be overwritten at best, and inconsistent with the general
 * ledger at worst.
 */
const loanRepaymentFields: INodeProperties[] = [
	{
		displayName: 'Against Loan',
		name: 'against_loan',
		type: 'string',
		default: '',
		description: 'The "name" field of the loan being repaid, e.g. ACC-LOAN-2026-00001',
	},
	{
		displayName: 'Amount Paid',
		name: 'amount_paid',
		type: 'number',
		default: 0,
		description:
			'Amount received, in the company currency. Frappe splits it itself across penalties, interest, charges and principal.',
	},
	{
		displayName: 'Bank Account',
		name: 'bank_account',
		type: 'string',
		default: '',
		description: "Lien vers un enregistrement du doctype Bank Account, celui de l'emprunteur",
	},
	{
		displayName: 'Cost Center',
		name: 'cost_center',
		type: 'string',
		default: '',
		description: 'Lien vers un enregistrement du doctype Cost Center, par ex. Main - A.',
	},
	{
		displayName: 'Loan Disbursement',
		name: 'loan_disbursement',
		type: 'string',
		default: '',
		description:
			'Target drawdown, for a "Line of Credit" product where each disbursement carries its own schedule. Not needed on a plain term loan.',
	},
	{
		displayName: 'Manual Remarks',
		name: 'manual_remarks',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		description:
			'Free-text comment. The field is allow_on_submit: it is the only one Update can still write on a submitted repayment.',
	},
	{
		displayName: 'Mode of Payment',
		name: 'mode_of_payment',
		type: 'string',
		default: '',
		description: 'Lien vers un enregistrement du doctype Mode of Payment, par ex. Wire Transfer.',
	},
	{
		displayName: 'Reference Date',
		name: 'reference_date',
		type: 'dateTime',
		default: '',
		description: "Date de l'encaissement chez la banque, pour rapprochement",
	},
	{
		displayName: 'Reference Number',
		name: 'reference_number',
		type: 'string',
		default: '',
		description: 'Bank reference of the receipt, for reconciliation',
	},
	{
		displayName: 'Repayment Account',
		name: 'payment_account',
		type: 'string',
		default: '',
		description:
			'Account debited by the entry. Frappe takes it from the loan product when the field is empty.',
	},
	{
		displayName: 'Repayment Type',
		name: 'repayment_type',
		type: 'options',
		options: REPAYMENT_TYPE_OPTIONS,
		default: 'Normal Repayment',
		description:
			'Nature of the movement. Drives the entries generated: a waiver and a normal repayment are not booked the same way at all.',
	},
	{
		displayName: 'Value Date',
		name: 'value_date',
		type: 'dateTime',
		default: '',
		description:
			'Accounting date Frappe uses for the entries and the interest computation. The field only exists from version-16 onwards, where it is mandatory.',
	},
];

/**
 * `posting_date` **deliberately** appears neither here nor in the collections.
 *
 * The doctype declares it `reqd`, which makes exposing it tempting — but `validate()` does
 * `self.posting_date = get_datetime()` **unconditionally**: any value sent is overwritten by
 * the processing instant, on create as well as on update. Frappe sets it before the mandatory
 * field check, so omitting the field goes through perfectly well.
 *
 * `value_date` is what carries the date the user chose: `loan_repayment.py` passes
 * `posting_date=self.value_date` to every entry it generates. Exposing `posting_date` would
 * therefore mean offering a field that does nothing, and letting the user believe the entry
 * is dated yesterday when it will be dated today.
 */
const REQUIRED_ON_CREATE = ['against_loan', 'amount_paid', 'value_date'];

export const loanRepaymentDescription: INodeProperties[] = [
	submittableOperationsFor('loanRepayment', 'loan repayment'),
	{
		displayName: 'Against Loan',
		name: 'against_loan',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanRepayment'], operation: ['create'] } },
		description: 'The "name" field of the loan being repaid, e.g. ACC-LOAN-2026-00001',
	},
	{
		displayName: 'Amount Paid',
		name: 'amount_paid',
		type: 'number',
		default: 0,
		required: true,
		displayOptions: { show: { resource: ['loanRepayment'], operation: ['create'] } },
		description: 'Amount received, in the company currency',
	},
	{
		displayName: 'Value Date',
		name: 'value_date',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanRepayment'], operation: ['create'] } },
		description:
			'Accounting date of the receipt: this one, not posting_date, is what Frappe uses to date the entries. It is a Datetime, unlike the posting_date of a loan.',
	},
	documentIdField(
		'loanRepayment',
		'The Frappe record "name" field. For a repayment it looks like LM-REP-0001.',
		SUBMITTABLE_DOCUMENT_OPERATIONS,
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanRepayment'], operation: ['create'] } },
		options: omitFields(loanRepaymentFields, REQUIRED_ON_CREATE),
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanRepayment'], operation: ['update'] } },
		options: loanRepaymentFields,
	},
	...getManyFields('loanRepayment'),
];
