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
		displayName: 'Cost Center',
		name: 'cost_center',
		type: 'string',
		default: '',
		description: 'Lien vers un enregistrement du doctype Cost Center, par ex. Main - A.',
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
		type: 'string',
		default: '',
		description: 'The "name" field of the loan concerned, e.g. ACC-LOAN-2026-00001',
	},
	{
		displayName: 'Loan Disbursement',
		name: 'loan_disbursement',
		type: 'string',
		default: '',
		description:
			'Target drawdown, for a "Line of Credit" product. Not needed on a plain term loan.',
	},
	{
		displayName: 'Value Date',
		name: 'value_date',
		type: 'dateTime',
		default: '',
		description:
			"Date comptable de l'abandon. C'est un champ Date sur ce doctype, alors que le value_date d'un remboursement est un Datetime. Obligatoire depuis version-16.",
	},
	{
		displayName: 'Write Off Account',
		name: 'write_off_account',
		type: 'string',
		default: '',
		description:
			'Expense account receiving the loss. Frappe takes the one from the loan product when the field is empty.',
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
const REQUIRED_ON_CREATE = ['loan', 'write_off_amount', 'value_date'];

export const loanWriteOffDescription: INodeProperties[] = [
	submittableOperationsFor('loanWriteOff', 'loan write off'),
	{
		displayName: 'Loan',
		name: 'loan',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanWriteOff'], operation: ['create'] } },
		description: 'The "name" field of the loan concerned, e.g. ACC-LOAN-2026-00001',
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
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanWriteOff'], operation: ['create'] } },
		options: omitFields(loanWriteOffFields, REQUIRED_ON_CREATE),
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
