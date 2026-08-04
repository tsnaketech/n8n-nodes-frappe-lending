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
		type: 'string',
		default: '',
		description: 'The "name" field of the loan being disbursed, e.g. ACC-LOAN-2026-00001',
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
		type: 'string',
		default: '',
		description: 'Account credited by the entry. Frappe takes it from the loan when the field is empty.',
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
		description: 'Date du virement chez la banque, pour rapprochement',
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

const REQUIRED_ON_CREATE = ['against_loan', 'disbursement_date', 'disbursed_amount'];

export const loanDisbursementDescription: INodeProperties[] = [
	submittableOperationsFor('loanDisbursement', 'loan disbursement'),
	{
		displayName: 'Against Loan',
		name: 'against_loan',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanDisbursement'], operation: ['create'] } },
		description: 'The "name" field of the loan being disbursed, e.g. ACC-LOAN-2026-00001',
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
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanDisbursement'], operation: ['create'] } },
		options: omitFields(loanDisbursementFields, REQUIRED_ON_CREATE),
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
