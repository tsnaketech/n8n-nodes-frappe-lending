import type { INodeProperties } from 'n8n-workflow';

import {
	SUBMITTABLE_DOCUMENT_OPERATIONS,
	documentIdField,
	getManyFields,
	omitFields,
	submittableOperationsFor,
} from './CommonDescription';

/**
 * `Loan Write Off` fields offered on create as well as update.
 *
 * `company`, `applicant`, `applicant_type` and `is_npa` are `read_only` with a `fetch_from`
 * on the loan — giving the loan is enough.
 *
 * The write-off account defaults to the one configured on the `Loan Product`. Overriding it
 * here posts the loss somewhere else, which is a decision for accounting, not for the
 * workflow: leave it empty unless you know why you are changing it.
 */
const loanWriteOffFields: INodeProperties[] = [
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
		displayName: 'Is Settlement Write Off',
		name: 'is_settlement_write_off',
		type: 'boolean',
		default: false,
		description:
			'Whether the write-off closes a negotiated settlement rather than recording an unrecoverable loss. Frappe posts it against the settlement accounts instead.',
	},
	{
		displayName: 'Loan',
		name: 'loan',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		description: 'The "name" field of the loan concerned, e.g. ACC-LOAN-2026-00001',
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
		displayName: 'Loan Disbursement',
		name: 'loan_disbursement',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		description:
			'Target drawdown, for a "Line of Credit" product. Not needed on a plain term loan.',
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: 'searchLoanDisbursement',
					searchable: true,
					searchFilterRequired: false,
				},
			},
			{
				displayName: 'By Name',
				name: 'name',
				type: 'string',
				placeholder: 'LM-DIS-00001',
			},
		],
	},
	{
		displayName: 'Value Date',
		name: 'value_date',
		type: 'dateTime',
		default: '',
		description:
			'Accounting date of the write-off. It is a Date field on this doctype, whereas the value_date of a repayment is a Datetime. Mandatory since version-16.',
	},
	{
		displayName: 'Write Off Account',
		name: 'write_off_account',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		description:
			'Expense account receiving the loss. Frappe takes the one from the loan product when the field is empty.',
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
		displayName: 'Write Off Amount',
		name: 'write_off_amount',
		type: 'number',
		default: 0,
		description:
			'Amount written off, in the company currency. Frappe caps it at the outstanding principal.',
	},
];

/**
 * `posting_date` is missing from the exposed fields for the same reason as on `Loan
 * Repayment`: `validate()` does `self.posting_date = getdate()` unconditionally, so any value
 * sent is overwritten by today's date. The entries themselves are dated from `value_date`.
 */
/**
 * Fields exposed at the top level on create, outside the collection.
 *
 * The node imports this list to know which parameters to read there, so the fields
 * drawn here and the fields sent cannot drift apart.
 */
export const LOAN_WRITE_OFF_REQUIRED_ON_CREATE = ['loan', 'write_off_amount', 'value_date'];

export const loanWriteOffDescription: INodeProperties[] = [
	submittableOperationsFor('loanWriteOff', 'loan write off'),
	{
		displayName: 'Loan',
		name: 'loan',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions: { show: { resource: ['loanWriteOff'], operation: ['create'] } },
		description: 'The "name" field of the loan concerned, e.g. ACC-LOAN-2026-00001',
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
		displayName: 'Write Off Amount',
		name: 'write_off_amount',
		type: 'number',
		default: 0,
		required: true,
		displayOptions: { show: { resource: ['loanWriteOff'], operation: ['create'] } },
		description: 'Amount written off, in the company currency',
	},
	{
		displayName: 'Value Date',
		name: 'value_date',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanWriteOff'], operation: ['create'] } },
		description:
			'Accounting date of the write-off: this one, not posting_date, is what Frappe uses to date the entries. It is a Date field here, whereas the value_date of a repayment is a Datetime.',
	},
	documentIdField(
		'loanWriteOff',
		'The Frappe record "name" field. For a write-off it looks like LM-WO-00001.',
		SUBMITTABLE_DOCUMENT_OPERATIONS,
		'LM-WO-00001',
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanWriteOff'], operation: ['create'] } },
		options: omitFields(loanWriteOffFields, LOAN_WRITE_OFF_REQUIRED_ON_CREATE),
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanWriteOff'], operation: ['update'] } },
		options: loanWriteOffFields,
	},
	...getManyFields('loanWriteOff'),
];
