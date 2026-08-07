import type { INodeProperties } from 'n8n-workflow';

import {
	SUBMITTABLE_DOCUMENT_OPERATIONS,
	documentIdField,
	getManyFields,
	omitFields,
} from './CommonDescription';

const APPLICANT_TYPE_OPTIONS = [
	{ name: 'Customer', value: 'Customer' },
	{ name: 'Employee', value: 'Employee' },
];

const REPAYMENT_FREQUENCY_OPTIONS = [
	{ name: 'Bi-Weekly', value: 'Bi-Weekly' },
	{ name: 'Daily', value: 'Daily' },
	{ name: 'Monthly', value: 'Monthly' },
	{ name: 'One Time', value: 'One Time' },
	{ name: 'Quarterly', value: 'Quarterly' },
	{ name: 'Weekly', value: 'Weekly' },
];

/**
 * `Loan` fields offered on create as well as update.
 *
 * Most of the doctype is off limits: `status`, `disbursed_amount`, `total_payment`,
 * `total_interest_payable`, `total_principal_paid`, `written_off_amount`,
 * `available_limit_amount`, `days_past_due`, `is_npa`, `classification_code` and the four
 * account links are `read_only` — computed by `loan.py` or fetched from the product. The
 * loan's own lifecycle drives them, not the API.
 *
 * `is_term_loan` and `repayment_schedule_type` are read-only too, and fetched from the
 * product: whether a loan amortises is a property of its `Loan Product`, decided when the
 * product is created, not per loan.
 *
 * The fields flagged `allow_on_submit` below — Freeze Account, Freeze Date, Manual NPA,
 * Unmark NPA, and the three Line of Credit limit fields — are the **only** ones Update can
 * still change once the loan is submitted. Everything else is frozen at that point.
 */
const loanFields: INodeProperties[] = [
	{
		displayName: 'Applicant',
		name: 'applicant',
		type: 'string',
		default: '',
		description:
			'The "name" field of the borrower: a Customer (e.g. CUST-2026-00012) or an Employee (e.g. HR-EMP-00001), depending on "Applicant Type".',
	},
	{
		displayName: 'Applicant Type',
		name: 'applicant_type',
		type: 'options',
		options: APPLICANT_TYPE_OPTIONS,
		default: 'Customer',
		description:
			'Doctype targeted by "Applicant". The field is a Dynamic Link: changing this type changes the table Frappe resolves the borrower in.',
	},
	{
		displayName: 'Auto Create Disbursement on Loan Booking',
		name: 'auto_create_disbursement_on_loan_booking',
		type: 'boolean',
		default: false,
		description:
			'Whether Frappe should create and submit the Loan Disbursement itself when the loan is submitted. Handy for a one-shot disbursement; leave it off when the loan is disbursed in tranches.',
	},
	{
		displayName: 'Company Name or ID',
		name: 'company',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getCompanies' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Cost Center Name or ID',
		name: 'cost_center',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getCostCenters' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Freeze Account',
		name: 'freeze_account',
		type: 'boolean',
		default: false,
		description:
			'Whether to freeze the loan account, which stops interest accrual and demand generation. Writable on a submitted loan.',
	},
	{
		displayName: 'Freeze Date',
		name: 'freeze_date',
		type: 'dateTime',
		default: '',
		description:
			'Account freeze date. Frappe makes it mandatory as soon as "Freeze Account" is on.',
	},
	{
		displayName: 'Is Secured Loan',
		name: 'is_secured_loan',
		type: 'boolean',
		default: false,
		description:
			'Whether the loan is backed by collateral. Frappe then expects a Loan Security Assignment before disbursement.',
	},
	{
		displayName: 'Limit Applicable End',
		name: 'limit_applicable_end',
		type: 'dateTime',
		default: '',
		description:
			'End of the limit validity. Mandatory for a "Line of Credit" product. Writable on a submitted loan.',
	},
	{
		displayName: 'Limit Applicable Start',
		name: 'limit_applicable_start',
		type: 'dateTime',
		default: '',
		description:
			'Start of the limit validity. Mandatory for a "Line of Credit" product. Writable on a submitted loan.',
	},
	{
		displayName: 'Loan Amount',
		name: 'loan_amount',
		type: 'number',
		default: 0,
		description:
			'Sanctioned amount, in the company currency. Frappe ignores it for a "Line of Credit" product, which works from a limit rather than a fixed amount.',
	},
	{
		displayName: 'Loan Category Name or ID',
		name: 'loan_category',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getLoanCategories' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Loan Partner Name or ID',
		name: 'loan_partner',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getLoanPartners' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Loan Product Name or ID',
		name: 'loan_product',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getLoanProducts' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Manual NPA',
		name: 'manual_npa',
		type: 'boolean',
		default: false,
		description:
			'Whether to classify the loan as non-performing by hand, without waiting for the days-past-due threshold. Writable on a submitted loan.',
	},
	{
		displayName: 'Maximum Limit Amount',
		name: 'maximum_limit_amount',
		type: 'number',
		default: 0,
		description:
			'Line of credit ceiling. Mandatory for a "Line of Credit" product. Writable on a submitted loan.',
	},
	{
		displayName: 'Monthly Repayment Amount',
		name: 'monthly_repayment_amount',
		type: 'number',
		default: 0,
		description:
			'Instalment amount. Used when "Repayment Method" is "Repay Fixed Amount per Period"; Frappe takes it from the loan application when the field is empty.',
	},
	{
		displayName: 'Moratorium Tenure',
		name: 'moratorium_tenure',
		type: 'number',
		default: 0,
		description: 'Number of moratorium periods before the first instalment',
	},
	{
		displayName: 'Moratorium Type',
		name: 'moratorium_type',
		type: 'options',
		options: [
			{ name: 'EMI', value: 'EMI' },
			{ name: 'Principal', value: 'Principal' },
		],
		default: 'EMI',
		description:
			'What the moratorium suspends: the whole instalment (EMI) or the principal only (Principal)',
	},
	{
		displayName: 'Penalty Charges Rate',
		name: 'penalty_charges_rate',
		type: 'number',
		default: 0,
		description:
			'Annual penalty rate as a percentage. Frappe takes it from the product when the field is empty.',
	},
	{
		displayName: 'Posting Date',
		name: 'posting_date',
		type: 'dateTime',
		default: '',
		description:
			'Accounting date of the loan. Frappe uses today when the field is empty. It is a Date field: the time is ignored.',
	},
	{
		displayName: 'Rate of Interest',
		name: 'rate_of_interest',
		type: 'number',
		default: 0,
		description:
			'Annual interest rate as a percentage. Frappe takes it from the product when the field is empty; setting it allows a negotiated rate on this loan.',
	},
	{
		displayName: 'Repayment Frequency',
		name: 'repayment_frequency',
		type: 'options',
		options: REPAYMENT_FREQUENCY_OPTIONS,
		default: 'Monthly',
		description: 'Instalment frequency',
	},
	{
		displayName: 'Repayment Method',
		name: 'repayment_method',
		type: 'options',
		options: [
			{ name: 'Repay Fixed Amount per Period', value: 'Repay Fixed Amount per Period' },
			{ name: 'Repay Over Number of Periods', value: 'Repay Over Number of Periods' },
		],
		default: 'Repay Over Number of Periods',
		description:
			'What is fixed: the instalment amount, or the number of instalments. Frappe derives the other.',
	},
	{
		displayName: 'Repayment Periods',
		name: 'repayment_periods',
		type: 'number',
		default: 0,
		description:
			'Number of instalments (Frappe label "Tenure"). Used when "Repayment Method" is "Repay Over Number of Periods".',
	},
	{
		displayName: 'Repayment Start Date',
		name: 'repayment_start_date',
		type: 'dateTime',
		default: '',
		description:
			'Date of the first instalment. Frappe uses it as the schedule origin for a "Monthly as per repayment start date" product.',
	},
	{
		displayName: 'Treatment of Interest',
		name: 'treatment_of_interest',
		type: 'options',
		options: [
			{ name: 'Add to First Repayment', value: 'Add to first repayment' },
			{ name: 'Capitalize', value: 'Capitalize' },
		],
		default: 'Capitalize',
		description:
			'What happens to interest accrued during the moratorium. Frappe requires it when "Moratorium Type" is EMI.',
	},
	{
		displayName: 'Unmark NPA',
		name: 'unmark_npa',
		type: 'boolean',
		default: false,
		description:
			'Whether to clear the non-performing classification on the next accrual. Writable on a submitted loan.',
	},
];

/**
 * Fields exposed at the top level on create, outside the collection.
 *
 * The node imports this list to know which parameters to read there, so the fields
 * drawn here and the fields sent cannot drift apart.
 */
export const LOAN_REQUIRED_ON_CREATE = ['applicant_type', 'applicant', 'company', 'loan_product'];

export const loanDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['loan'] } },
		// Written out literally rather than built from `submittableOperationsFor`: on top of CRUD
		// and the docstatus transitions, `Loan` is the one resource that carries the app's own
		// business endpoints. Those are whitelisted methods under `/api/method/lending.*`, not
		// REST operations — see the execute loop.
		options: [
			{
				name: 'Apply Charge',
				value: 'applyCharge',
				description:
					'Apply charges on a loan and generate the matching demand. Requires the lending.api module, absent before version-16.',
				action: 'Apply a charge to a loan',
			},
			{
				name: 'Cancel',
				value: 'cancel',
				description: 'Cancel a submitted loan (docstatus 2)',
				action: 'Cancel a loan',
			},
			{
				name: 'Create',
				value: 'create',
				description: 'Create a loan as a draft',
				action: 'Create a loan',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Delete a loan',
				action: 'Delete a loan',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a loan',
				action: 'Get a loan',
			},
			{
				name: 'Get Due Details',
				value: 'getDueDetails',
				description:
					'Compute what is due on a loan at a given date. Requires the lending.api module, absent before version-16.',
				action: 'Get due details for a loan',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many loans',
				action: 'Get many loans',
			},
			{
				name: 'Request Closure',
				value: 'requestClosure',
				description: 'Request the closure of a settled loan',
				action: 'Request closure of a loan',
			},
			{
				name: 'Submit',
				value: 'submit',
				description: 'Submit a draft loan (docstatus 1)',
				action: 'Submit a loan',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a loan',
				action: 'Update a loan',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Applicant Type',
		name: 'applicant_type',
		type: 'options',
		options: APPLICANT_TYPE_OPTIONS,
		default: 'Customer',
		required: true,
		displayOptions: { show: { resource: ['loan'], operation: ['create'] } },
		description: 'Doctype targeted by "Applicant": Customer or Employee',
	},
	{
		displayName: 'Applicant',
		name: 'applicant',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loan'], operation: ['create'] } },
		description:
			'The "name" field of the borrower, e.g. CUST-2026-00012 for a Customer or HR-EMP-00001 for an Employee',
	},
	{
		displayName: 'Company Name or ID',
		name: 'company',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getCompanies' },
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loan'], operation: ['create'] } },
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Loan Product Name or ID',
		name: 'loan_product',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getLoanProducts' },
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loan'], operation: ['create'] } },
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	documentIdField(
		'loan',
		'The Frappe record "name" field. For a loan it looks like ACC-LOAN-2026-00001.',
		[...SUBMITTABLE_DOCUMENT_OPERATIONS, 'applyCharge', 'getDueDetails', 'requestClosure'],
		'ACC-LOAN-2026-00001',
	),
	{
		displayName: 'As on Date',
		name: 'as_on_date',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loan'], operation: ['getDueDetails'] } },
		description:
			'Date the computation stops at. Interest and penalties accrue up to that date, so it is not cosmetic: shifting it by one day changes the amount due.',
	},
	{
		displayName: 'Charge Type',
		name: 'charge_type',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loan'], operation: ['applyCharge'] } },
		description:
			'Charge type. Frappe creates the matching Item when it does not exist yet, e.g. Processing fee.',
	},
	{
		displayName: 'Based On',
		name: 'based_on',
		type: 'options',
		options: [
			{ name: 'Flat', value: 'Flat' },
			{ name: 'On Outstanding Principal', value: 'On Outstanding Principal' },
			{ name: 'On Total Payable Amount', value: 'On Total Payable Amount' },
		],
		default: 'Flat',
		required: true,
		displayOptions: { show: { resource: ['loan'], operation: ['applyCharge'] } },
		description:
			'Charge base. "Flat" uses "Amount"; the other two apply "Percentage" to the outstanding principal or to the total payable.',
	},
	{
		displayName: 'Charge Options',
		name: 'chargeOptions',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['loan'], operation: ['applyCharge'] } },
		options: [
			{
				displayName: 'Amount',
				name: 'amount',
				type: 'number',
				default: 0,
				description: 'Flat charge amount. Used when "Based On" is Flat.',
			},
			{
				displayName: 'Charge Applicable Date',
				name: 'charge_applicable_date',
				type: 'dateTime',
				default: '',
				description: 'Date the charge falls due. Frappe uses today when the field is empty.',
			},
			{
				displayName: 'Percentage',
				name: 'percentage',
				type: 'number',
				default: 0,
				description:
					'Rate as a percentage. Used when "Based On" is "On Outstanding Principal" or "On Total Payable Amount".',
			},
		],
	},
	{
		displayName: 'Closure Options',
		name: 'closureOptions',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['loan'], operation: ['requestClosure'] } },
		options: [
			{
				displayName: 'Auto Close',
				name: 'auto_close',
				type: 'boolean',
				default: false,
				description:
					'Whether to close the loan outright instead of only flagging it "Loan Closure Requested" for a human to confirm',
			},
			{
				displayName: 'Posting Date',
				name: 'posting_date',
				type: 'dateTime',
				default: '',
				description: 'Date the balance is computed at. Frappe uses today when the field is empty.',
			},
		],
	},
	{
		displayName: 'Loan Disbursement',
		name: 'loan_disbursement',
		type: 'string',
		default: '',
		displayOptions: { show: { resource: ['loan'], operation: ['getDueDetails'] } },
		description:
			'Restrict the computation to one drawdown, for a "Line of Credit" product. Leave empty on a plain term loan.',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loan'], operation: ['create'] } },
		options: omitFields(loanFields, LOAN_REQUIRED_ON_CREATE),
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loan'], operation: ['update'] } },
		options: loanFields,
	},
	...getManyFields('loan'),
];
