import type { INodeProperties } from 'n8n-workflow';

import { documentIdField, getManyFields, omitFields, operationsFor } from './CommonDescription';

/**
 * `Loan Product` is the loan template: rate, tenure rules and the accounts every posting
 * lands in. It is **not** submittable — the one master doctype of this node that is plain
 * CRUD.
 *
 * Watch the name: this doctype was called **`Loan Type`** in ERPNext up to v13, and every
 * older tutorial still says so. `/api/resource/Loan Type` returns 404 on a site running
 * the `lending` app.
 *
 * `name` is the `product_code` (`autoname: field:product_code`), so the code is the
 * document ID you pass everywhere else — not the product name.
 *
 * Only the accounts a workflow realistically sets are exposed. The doctype carries around
 * twenty more (suspense, accrued, waiver and additional-interest accounts): they are
 * chart-of-accounts wiring, set once in the Frappe UI, and getting one of them wrong
 * silently misposts every entry the product generates.
 *
 * The four **collection offset sequences** are the exception, and they are exposed. They
 * carry no `reqd` flag, so nothing in the schema announces them — but version-16 validates
 * `collection_offset_sequence_for_standard_asset` in Python and refuses the insert with
 * "Collection Offset Sequence For Standard Asset is mandatory. Please set it in Loan
 * Product or Company". Leaving them out would make the resource uncreatable on a company
 * that has no default configured.
 */
const loanProductFields: INodeProperties[] = [
	{
		displayName: 'Advance Payment Handling',
		name: 'advance_payment_handling',
		type: 'options',
		options: [
			{ name: 'Reduce EMI', value: 'Reduce EMI' },
			{ name: 'Reduce Tenure', value: 'Reduce Tenure' },
		],
		default: 'Reduce Tenure',
		description:
			'What Frappe does with an early payment: shorten the tenure or lower the instalment',
	},
	{
		displayName: 'Auto Write Off Amount',
		name: 'write_off_amount',
		type: 'number',
		default: 0,
		description:
			'Outstanding amount below which Frappe automatically settles the loan, in the company currency',
	},
	{
		displayName: 'Collection Offset Sequence for Settlement Collection',
		name: 'collection_offset_sequence_for_settlement_collection',
		type: 'string',
		default: '',
		description:
			'Link to a Loan Demand Offset Order, applied when a negotiated settlement is received',
	},
	{
		displayName: 'Collection Offset Sequence for Standard Asset',
		name: 'collection_offset_sequence_for_standard_asset',
		type: 'string',
		default: '',
		description:
			'Link to a Loan Demand Offset Order: the order in which a receipt is applied to penalty, interest, principal and charges. Version-16 validates it in Python and refuses to create the product when it is empty, unless the company carries a default one.',
	},
	{
		displayName: 'Collection Offset Sequence for Sub-Standard Asset',
		name: 'collection_offset_sequence_for_sub_standard_asset',
		type: 'string',
		default: '',
		description:
			'Link to a Loan Demand Offset Order, applied once the loan is classified NPA (non-performing asset)',
	},
	{
		displayName: 'Collection Offset Sequence for Written-Off Asset',
		name: 'collection_offset_sequence_for_written_off_asset',
		type: 'string',
		default: '',
		description:
			'Link to a Loan Demand Offset Order, applied to recoveries on an already written-off debt',
	},
	{
		displayName: 'Company',
		name: 'company',
		type: 'string',
		default: '',
		description: 'The "name" field of the ERPNext company, e.g. Acme SAS',
	},
	{
		displayName: 'Cyclic Day of the Month',
		name: 'cyclic_day_of_the_month',
		type: 'number',
		default: 0,
		description:
			'Day of the month the instalment falls on. Required by Frappe when "Repayment Schedule Type" is "Monthly as per cycle date".',
	},
	{
		displayName: 'Days Past Due Threshold for NPA',
		name: 'days_past_due_threshold_for_npa',
		type: 'number',
		default: 0,
		description:
			'Number of days past due beyond which the loan is classified NPA (non-performing asset)',
	},
	{
		displayName: 'Disabled',
		name: 'disabled',
		type: 'boolean',
		default: false,
		description: 'Whether the product is retired and can no longer be selected on a new loan',
	},
	{
		displayName: 'Disbursement Account',
		name: 'disbursement_account',
		type: 'string',
		default: '',
		description: 'Account credited on disbursement, e.g. Bank Account - A',
	},
	{
		displayName: 'Grace Period in Days',
		name: 'grace_period_in_days',
		type: 'number',
		default: 0,
		description: 'Grace days after the due date before the penalty starts accruing',
	},
	{
		displayName: 'Interest Income Account',
		name: 'interest_income_account',
		type: 'string',
		default: '',
		description: 'Income account accrued interest is booked to',
	},
	{
		displayName: 'Interest Receivable Account',
		name: 'interest_receivable_account',
		type: 'string',
		default: '',
		description: 'Asset account carrying accrued interest not received yet',
	},
	{
		displayName: 'Is Term Loan',
		name: 'is_term_loan',
		type: 'boolean',
		default: false,
		description:
			'Whether the product amortises over a fixed schedule. A term loan gets a Loan Repayment Schedule on submission; a demand loan does not.',
	},
	{
		displayName: 'Loan Account',
		name: 'loan_account',
		type: 'string',
		default: '',
		description: 'Asset account carrying the outstanding principal',
	},
	{
		displayName: 'Loan Category',
		name: 'loan_category',
		type: 'string',
		default: '',
		description: 'Lien vers un enregistrement du doctype Loan Category',
	},
	{
		displayName: 'Maximum Loan Amount',
		name: 'maximum_loan_amount',
		type: 'number',
		default: 0,
		description: 'Maximum amount this product can fund',
	},
	{
		displayName: 'Min Days Between Disbursement and First Repayment',
		name: 'min_days_bw_disbursement_first_repayment',
		type: 'number',
		default: 0,
		description:
			'Minimum gap between disbursement and first instalment. Used by Frappe to shift the cycle when the disbursement falls too close to the cycle date.',
	},
	{
		displayName: 'Penalty Income Account',
		name: 'penalty_income_account',
		type: 'string',
		default: '',
		description: 'Income account receiving late penalties',
	},
	{
		displayName: 'Penalty Interest Rate',
		name: 'penalty_interest_rate',
		type: 'number',
		default: 0,
		description: 'Annual penalty rate as a percentage, applied beyond the grace period',
	},
	{
		displayName: 'Penalty Receivable Account',
		name: 'penalty_receivable_account',
		type: 'string',
		default: '',
		description: 'Asset account carrying accrued penalties not received yet',
	},
	{
		displayName: 'Product Code',
		name: 'product_code',
		type: 'string',
		default: '',
		description:
			'Product code. Frappe uses it as the document identifier (autoname field:product_code): this is the value "Loan Product" expects on a loan.',
	},
	{
		displayName: 'Product Name',
		name: 'product_name',
		type: 'string',
		default: '',
		description: 'Human-readable product label, e.g. Car loan 60 months',
	},
	{
		displayName: 'Rate of Interest',
		name: 'rate_of_interest',
		type: 'number',
		default: 0,
		description: 'Annual interest rate as a percentage',
	},
	{
		displayName: 'Repayment Account',
		name: 'payment_account',
		type: 'string',
		default: '',
		description: 'Account debited by a repayment, e.g. Bank Account - A',
	},
	{
		displayName: 'Repayment Date On',
		name: 'repayment_date_on',
		type: 'options',
		options: [
			{ name: 'End of the Current Month', value: 'End of the current month' },
			{ name: 'Start of the Next Month', value: 'Start of the next month' },
		],
		default: 'End of the current month',
		description:
			'Where the instalment falls within the month. Required by Frappe when "Repayment Schedule Type" is "Pro-rated calendar months".',
	},
	{
		displayName: 'Repayment Schedule Type',
		name: 'repayment_schedule_type',
		type: 'options',
		options: [
			{ name: 'Flat Interest Rate', value: 'Flat Interest Rate' },
			{ name: 'Line of Credit', value: 'Line of Credit' },
			{ name: 'Monthly as per Cycle Date', value: 'Monthly as per cycle date' },
			{ name: 'Monthly as per Repayment Start Date', value: 'Monthly as per repayment start date' },
			{ name: 'Pro-Rated Calendar Months', value: 'Pro-rated calendar months' },
		],
		default: 'Monthly as per repayment start date',
		description:
			'How the schedule is computed. Required by Frappe as soon as "Is Term Loan" is on. "Line of Credit" and "Flat Interest Rate" only exist from Frappe Lending version-16 onwards.',
	},
	{
		displayName: 'Sanctioned Amount Tolerance',
		name: 'sanctioned_amount_tolerance_percentage',
		type: 'number',
		default: 0,
		description:
			'Tolerated gap as a percentage between the sanctioned and the disbursed amount before Frappe refuses the disbursement',
	},
	{
		displayName: 'Write Off Account',
		name: 'write_off_account',
		type: 'string',
		default: '',
		description: 'Expense account receiving write-offs',
	},
];

const REQUIRED_ON_CREATE = ['product_code', 'product_name', 'company', 'rate_of_interest'];

export const loanProductDescription: INodeProperties[] = [
	operationsFor('loanProduct', 'loan product'),
	{
		displayName: 'Product Code',
		name: 'product_code',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanProduct'], operation: ['create'] } },
		description:
			'Product code, which becomes the document identifier. Must be unique on the site.',
	},
	{
		displayName: 'Product Name',
		name: 'product_name',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanProduct'], operation: ['create'] } },
		description: 'Human-readable product label, e.g. Car loan 60 months',
	},
	{
		displayName: 'Company',
		name: 'company',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanProduct'], operation: ['create'] } },
		description: 'The "name" field of the ERPNext company, e.g. Acme SAS',
	},
	{
		displayName: 'Rate of Interest',
		name: 'rate_of_interest',
		type: 'number',
		default: 0,
		required: true,
		displayOptions: { show: { resource: ['loanProduct'], operation: ['create'] } },
		description: 'Annual interest rate as a percentage',
	},
	documentIdField(
		'loanProduct',
		'The Frappe record "name" field. For a loan product it is its "Product Code", e.g. CREDIT-AUTO-60.',
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanProduct'], operation: ['create'] } },
		options: omitFields(loanProductFields, REQUIRED_ON_CREATE),
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanProduct'], operation: ['update'] } },
		// `product_code` is the autoname source, so it *is* the document ID. Changing it is a
		// rename (`frappe.rename_doc`), not a field update: a PUT carrying it is ignored.
		options: omitFields(loanProductFields, ['product_code']),
	},
	...getManyFields('loanProduct'),
];
