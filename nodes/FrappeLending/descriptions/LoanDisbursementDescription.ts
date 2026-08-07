import type { INodeProperties } from 'n8n-workflow';

import {
	SUBMITTABLE_DOCUMENT_OPERATIONS,
	documentIdField,
	getManyFields,
	omitFields,
	submittableOperationsFor,
} from './CommonDescription';

/**
 * `Loan Disbursement` fields offered on create as well as update.
 *
 * `company`, `applicant` and `applicant_type` are `reqd` in the doctype but also
 * `read_only` with a `fetch_from` on `against_loan`: Frappe fills them from the loan and
 * overwrites anything sent. They are deliberately not exposed — giving the loan is enough.
 *
 * `broken_period_interest`, `principal_amount_paid`, `status` and `tranche_number` are
 * computed by `loan_disbursement.py` on submit.
 *
 * The `Repayment Frequency`, `Repayment Method`, `Repayment Start Date` and `Tenure` fields
 * only matter for a **Line of Credit** product, where each disbursement carries its own
 * schedule. On a term loan the schedule comes from the loan.
 */
const loanDisbursementFields: INodeProperties[] = [
	{
		displayName: 'Against Loan',
		name: 'against_loan',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		description: 'The "name" field of the loan being disbursed, e.g. ACC-LOAN-2026-00001',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchLoan',
					searchable: true,
					searchFilterRequired: false,
				},
			},
			{
				displayName: 'By Name',
				name: 'name',
				type: 'string',
				placeholder: 'ACC-LOAN-2026-00001',
			},
		],
	},
	{
		displayName: 'Bank Account',
		name: 'bank_account',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchBankAccount',
					searchable: true,
					searchFilterRequired: false,
				},
			},
			{
				displayName: 'By Name',
				name: 'name',
				type: 'string',
				placeholder: 'Main Account - ACME',
			},
		],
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
		displayName: 'Disbursed Amount',
		name: 'disbursed_amount',
		type: 'number',
		default: 0,
		description:
			'Amount disbursed, in the company currency. Frappe refuses a total above the sanctioned amount, within the tolerance set on the product.',
	},
	{
		displayName: 'Disbursement Account',
		name: 'disbursement_account',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		description:
			'Account credited by the entry. Frappe takes it from the loan when the field is empty.',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchAccount',
					searchable: true,
					searchFilterRequired: false,
				},
			},
			{
				displayName: 'By Name',
				name: 'name',
				type: 'string',
				placeholder: 'Loans - ACME',
			},
		],
	},
	{
		displayName: 'Disbursement Date',
		name: 'disbursement_date',
		type: 'dateTime',
		default: '',
		description:
			'Disbursement date. This is what starts the interest accrual, not the document creation date.',
	},
	{
		displayName: 'Mode of Payment Name or ID',
		name: 'mode_of_payment',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getModesOfPayment' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Reference Date',
		name: 'reference_date',
		type: 'dateTime',
		default: '',
		description: 'Date of the transfer at the bank, for reconciliation',
	},
	{
		displayName: 'Reference Number',
		name: 'reference_number',
		type: 'string',
		default: '',
		description: 'Bank reference of the transfer, for reconciliation',
	},
	{
		displayName: 'Repayment Frequency',
		name: 'repayment_frequency',
		type: 'options',
		options: [
			{ name: 'Bi-Weekly', value: 'Bi-Weekly' },
			{ name: 'Daily', value: 'Daily' },
			{ name: 'Monthly', value: 'Monthly' },
			{ name: 'One Time', value: 'One Time' },
			{ name: 'Quarterly', value: 'Quarterly' },
			{ name: 'Weekly', value: 'Weekly' },
		],
		default: 'Monthly',
		description: 'Instalment frequency of this drawdown, for a "Line of Credit" product',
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
			'What is fixed for this drawdown. Frappe takes it from the loan when the field is empty.',
	},
	{
		displayName: 'Repayment Start Date',
		name: 'repayment_start_date',
		type: 'dateTime',
		default: '',
		description: 'Date of the first instalment of this drawdown',
	},
	{
		displayName: 'Tenure',
		name: 'tenure',
		type: 'number',
		default: 0,
		description:
			'Number of instalments in this drawdown. Frappe requires it for a "Line of Credit" product.',
	},
	{
		displayName: 'Withhold Security Deposit',
		name: 'withhold_security_deposit',
		type: 'boolean',
		default: false,
		description:
			'Whether to retain the security deposit out of the disbursed amount instead of paying it out',
	},
];

/**
 * Fields exposed at the top level on create, outside the collection.
 *
 * The node imports this list to know which parameters to read there, so the fields
 * drawn here and the fields sent cannot drift apart.
 */
export const LOAN_DISBURSEMENT_REQUIRED_ON_CREATE = [
	'against_loan',
	'disbursement_date',
	'disbursed_amount',
];

export const loanDisbursementDescription: INodeProperties[] = [
	submittableOperationsFor('loanDisbursement', 'loan disbursement'),
	{
		displayName: 'Against Loan',
		name: 'against_loan',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions: { show: { resource: ['loanDisbursement'], operation: ['create'] } },
		description: 'The "name" field of the loan being disbursed, e.g. ACC-LOAN-2026-00001',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchLoan',
					searchable: true,
					searchFilterRequired: false,
				},
			},
			{
				displayName: 'By Name',
				name: 'name',
				type: 'string',
				placeholder: 'ACC-LOAN-2026-00001',
			},
		],
	},
	{
		displayName: 'Disbursement Date',
		name: 'disbursement_date',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanDisbursement'], operation: ['create'] } },
		description: 'Disbursement date, the one that starts the interest accrual',
	},
	{
		displayName: 'Disbursed Amount',
		name: 'disbursed_amount',
		type: 'number',
		default: 0,
		required: true,
		displayOptions: { show: { resource: ['loanDisbursement'], operation: ['create'] } },
		description: 'Amount disbursed, in the company currency',
	},
	documentIdField(
		'loanDisbursement',
		'The Frappe record "name" field. For a disbursement it looks like LM-DIS-00001.',
		SUBMITTABLE_DOCUMENT_OPERATIONS,
		'LM-DIS-00001',
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanDisbursement'], operation: ['create'] } },
		options: omitFields(loanDisbursementFields, LOAN_DISBURSEMENT_REQUIRED_ON_CREATE),
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanDisbursement'], operation: ['update'] } },
		options: loanDisbursementFields,
	},
	...getManyFields('loanDisbursement'),
];
