import type { INodeProperties } from 'n8n-workflow';

import { documentIdField, getManyFields, omitFields, operationsFor } from './CommonDescription';

/**
 * `Loan Security` is the collateral **register**: one record per pledgeable asset, with its
 * valuation and its haircut. It is not submittable — master data, like `Loan Product`.
 *
 * `name` is the `loan_security_code` (`autoname: field:loan_security_code`).
 *
 * `haircut` and `loan_to_value_ratio` carry a `fetch_from` on the security type but are
 * **not** read-only: leaving them empty inherits the type's values, filling them overrides
 * them for this one asset. `utilized_security_value` and `available_security_value` are
 * read-only, maintained by the assignment and release documents.
 *
 * Attaching a security to a loan is a separate doctype — `Loan Security Assignment`, called
 * `Loan Security Pledge` before the app left ERPNext — which this node does not expose. See
 * the README.
 */
const loanSecurityFields: INodeProperties[] = [
	{
		displayName: 'Disabled',
		name: 'disabled',
		type: 'boolean',
		default: false,
		description: 'Whether the security is retired and can no longer be pledged against a loan',
	},
	{
		displayName: 'Haircut',
		name: 'haircut',
		type: 'number',
		default: 0,
		description:
			'Haircut as a percentage applied to the asset value. Frappe takes the one from the security type when the field is empty.',
	},
	{
		displayName: 'Loan Security Code',
		name: 'loan_security_code',
		type: 'string',
		default: '',
		description:
			'Code of the security. Frappe uses it as the document identifier (autoname field:loan_security_code).',
	},
	{
		displayName: 'Loan Security Name',
		name: 'loan_security_name',
		type: 'string',
		default: '',
		description: 'Human-readable asset label, e.g. Renault Clio 2024 – AB-123-CD',
	},
	{
		displayName: 'Loan Security Type Name or ID',
		name: 'loan_security_type',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getLoanSecurityTypes' },
		default: '',
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Loan to Value Ratio',
		name: 'loan_to_value_ratio',
		type: 'number',
		default: 0,
		description:
			'Loan-to-value ratio as a percentage. Frappe takes the one from the security type when the field is empty.',
	},
	{
		displayName: 'Original Security Value',
		name: 'original_security_value',
		type: 'number',
		default: 0,
		description:
			'Original value of the asset, in the company currency. This is the base the haircut applies to.',
	},
];

/**
 * Fields exposed at the top level on create, outside the collection.
 *
 * The node imports this list to know which parameters to read there, so the fields
 * drawn here and the fields sent cannot drift apart.
 */
export const LOAN_SECURITY_REQUIRED_ON_CREATE = [
	'loan_security_code',
	'loan_security_name',
	'loan_security_type',
];

export const loanSecurityDescription: INodeProperties[] = [
	operationsFor('loanSecurity', 'loan security', 'loan securities'),
	{
		displayName: 'Loan Security Code',
		name: 'loan_security_code',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanSecurity'], operation: ['create'] } },
		description:
			'Security code, which becomes the document identifier. Must be unique on the site.',
	},
	{
		displayName: 'Loan Security Name',
		name: 'loan_security_name',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanSecurity'], operation: ['create'] } },
		description: 'Human-readable asset label, e.g. Renault Clio 2024 – AB-123-CD',
	},
	{
		displayName: 'Loan Security Type Name or ID',
		name: 'loan_security_type',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getLoanSecurityTypes' },
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanSecurity'], operation: ['create'] } },
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	documentIdField(
		'loanSecurity',
		'The Frappe record "name" field. For a security it is its "Loan Security Code", e.g. VEH-AB123CD.',
		undefined,
		'VEH-AB123CD',
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanSecurity'], operation: ['create'] } },
		options: omitFields(loanSecurityFields, LOAN_SECURITY_REQUIRED_ON_CREATE),
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanSecurity'], operation: ['update'] } },
		// `loan_security_code` is the autoname source, so it *is* the document ID. Changing it is
		// a rename (`frappe.rename_doc`), not a field update: a PUT carrying it is ignored.
		options: omitFields(loanSecurityFields, ['loan_security_code']),
	},
	...getManyFields('loanSecurity'),
];
