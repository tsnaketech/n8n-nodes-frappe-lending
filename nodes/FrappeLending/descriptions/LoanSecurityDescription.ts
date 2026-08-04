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
			"Code de la garantie. Frappe s'en sert comme identifiant du document (autoname field:loan_security_code).",
	},
	{
		displayName: 'Loan Security Name',
		name: 'loan_security_name',
		type: 'string',
		default: '',
		description: 'Human-readable asset label, e.g. Renault Clio 2024 – AB-123-CD',
	},
	{
		displayName: 'Loan Security Type',
		name: 'loan_security_type',
		type: 'string',
		default: '',
		description:
			'Link to a Loan Security Type doctype record, e.g. Vehicle or Gold. It carries the default haircut and ratio.',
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

const REQUIRED_ON_CREATE = ['loan_security_code', 'loan_security_name', 'loan_security_type'];

export const loanSecurityDescription: INodeProperties[] = [
	operationsFor('loanSecurity', 'loan security'),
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
		displayName: 'Loan Security Type',
		name: 'loan_security_type',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanSecurity'], operation: ['create'] } },
		description:
			'Lien vers un enregistrement du doctype Loan Security Type, par ex. Vehicle ou Gold.',
	},
	documentIdField(
		'loanSecurity',
		'The Frappe record "name" field. For a security it is its "Loan Security Code", e.g. VEH-AB123CD.',
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanSecurity'], operation: ['create'] } },
		options: omitFields(loanSecurityFields, REQUIRED_ON_CREATE),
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
