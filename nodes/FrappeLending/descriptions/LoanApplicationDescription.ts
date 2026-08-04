import type { INodeProperties } from 'n8n-workflow';

import {
	approvalOperationsFor,
	documentIdField,
	getManyFields,
	omitFields,
} from './CommonDescription';

const APPLICANT_TYPE_OPTIONS = [
	{ name: 'Customer', value: 'Customer' },
	{ name: 'Employee', value: 'Employee' },
];

const STATUS_OPTIONS = [
	{ name: 'Approved', value: 'Approved' },
	{ name: 'Open', value: 'Open' },
	{ name: 'Rejected', value: 'Rejected' },
];

/**
 * `Loan Application` fields offered on create as well as update.
 *
 * `rate_of_interest`, `total_payable_interest`, `total_payable_amount`,
 * `maximum_loan_amount` and `is_term_loan` are absent by design: the doctype declares them
 * `read_only`, three of them computed by `loan_application.py` and the other two carrying a
 * `fetch_from` on the product. Frappe overwrites whatever is sent.
 *
 * The child tables (`proposed_pledges`, `documents`, `co_applicants`) are not exposed
 * either — see the README for the reasoning.
 */
const loanApplicationFields: INodeProperties[] = [
	{
		displayName: 'Address Line 1',
		name: 'address_line_1',
		type: 'string',
		default: '',
		description:
			"Adresse du demandeur. Frappe ne l'utilise que pour un demandeur de type Customer.",
	},
	{
		displayName: 'Address Line 2',
		name: 'address_line_2',
		type: 'string',
		default: '',
		description: 'Applicant address line 2',
	},
	{
		displayName: 'Applicant',
		name: 'applicant',
		type: 'string',
		default: '',
		description:
			'The "name" field of the applicant: a Customer (e.g. CUST-2026-00012) or an Employee (e.g. HR-EMP-00001), depending on "Applicant Type".',
	},
	{
		displayName: 'Applicant Email Address',
		name: 'applicant_email_address',
		type: 'string',
		placeholder: 'nom@email.com',
		default: '',
		description:
			'Applicant e-mail. Frappe makes it mandatory when "Applicant Type" is Customer.',
	},
	{
		displayName: 'Applicant Name',
		name: 'applicant_name',
		type: 'string',
		default: '',
		description:
			'Applicant first name (the Frappe label is "First Name"). Used for a Customer applicant.',
	},
	{
		displayName: 'Applicant Phone Number',
		name: 'applicant_phone_number',
		type: 'string',
		default: '',
		description:
			'Applicant phone number. Frappe makes it mandatory when "Applicant Type" is Customer.',
	},
	{
		displayName: 'Applicant Type',
		name: 'applicant_type',
		type: 'options',
		options: APPLICANT_TYPE_OPTIONS,
		default: 'Customer',
		description:
			'Doctype targeted by "Applicant". The field is a Dynamic Link: changing this type changes the table Frappe resolves the applicant in.',
	},
	{
		displayName: 'City',
		name: 'city',
		type: 'string',
		default: '',
		description: 'Ville du demandeur',
	},
	{
		displayName: 'Company',
		name: 'company',
		type: 'string',
		default: '',
		description: 'The "name" field of the lending ERPNext company, e.g. Acme SAS',
	},
	{
		displayName: 'Country',
		name: 'country',
		type: 'string',
		default: '',
		description: 'Lien vers un enregistrement du doctype Country, par ex. France.',
	},
	{
		displayName: 'Is Secured Loan',
		name: 'is_secured_loan',
		type: 'boolean',
		default: false,
		description:
			'Whether the loan is backed by collateral. Frappe then expects a Proposed Pledge table, which this node does not expose — build it in the Frappe UI.',
	},
	{
		displayName: 'Loan Amount',
		name: 'loan_amount',
		type: 'number',
		default: 0,
		description: 'Requested amount, in the company currency',
	},
	{
		displayName: 'Loan Product',
		name: 'loan_product',
		type: 'string',
		default: '',
		description:
			'The "name" field of the loan product, that is its Product Code. Note: the doctype was called Loan Type before ERPNext v14.',
	},
	{
		displayName: 'Loan Purpose',
		name: 'loan_purpose',
		type: 'string',
		default: '',
		description: 'Lien vers un enregistrement du doctype Loan Purpose',
	},
	{
		displayName: 'Posting Date',
		name: 'posting_date',
		type: 'dateTime',
		default: '',
		description:
			'Application date (Frappe label "Application Date"). Frappe uses today when the field is empty.',
	},
	{
		displayName: 'Repayment Amount',
		name: 'repayment_amount',
		type: 'number',
		default: 0,
		description:
			'Desired monthly instalment. Used when "Repayment Method" is "Repay Fixed Amount per Period".',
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
			'Tenure in months. Used when "Repayment Method" is "Repay Over Number of Periods".',
	},
	{
		displayName: 'State',
		name: 'state',
		type: 'string',
		default: '',
		description: 'Applicant state or region',
	},
	{
		displayName: 'Status',
		name: 'status',
		type: 'options',
		options: STATUS_OPTIONS,
		default: 'Open',
		description:
			'Application status. The field sits at permlevel 1 in Frappe: an authorised role (Loan Manager) is required to write it. Prefer the Approve and Reject operations, which chain status and submission.',
	},
	{
		displayName: 'ZIP Code',
		name: 'zip_code',
		type: 'number',
		default: 0,
		description:
			'Applicant postcode. Frappe declares it as an Int, so a postcode starting with a zero loses that zero.',
	},
];

const REQUIRED_ON_CREATE = ['applicant_type', 'company', 'loan_product'];

export const loanApplicationDescription: INodeProperties[] = [
	approvalOperationsFor('loanApplication', 'loan application'),
	{
		displayName: 'Applicant Type',
		name: 'applicant_type',
		type: 'options',
		options: APPLICANT_TYPE_OPTIONS,
		default: 'Customer',
		required: true,
		displayOptions: { show: { resource: ['loanApplication'], operation: ['create'] } },
		description: 'Doctype targeted by "Applicant": Customer or Employee',
	},
	{
		displayName: 'Company',
		name: 'company',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanApplication'], operation: ['create'] } },
		description: 'The "name" field of the lending ERPNext company, e.g. Acme SAS',
	},
	{
		displayName: 'Loan Product',
		name: 'loan_product',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanApplication'], operation: ['create'] } },
		description: 'The "name" field of the loan product, that is its Product Code, e.g. CREDIT-AUTO-60',
	},
	documentIdField(
		'loanApplication',
		'The Frappe record "name" field. For a loan application it looks like ACC-LOAP-2026-00001.',
		['get', 'update', 'delete', 'submit', 'cancel', 'approve', 'reject'],
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanApplication'], operation: ['create'] } },
		options: omitFields(loanApplicationFields, REQUIRED_ON_CREATE),
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add field',
		default: {},
		displayOptions: { show: { resource: ['loanApplication'], operation: ['update'] } },
		options: loanApplicationFields,
	},
	{
		displayName: 'Approval Options',
		name: 'approvalOptions',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: {
			show: { resource: ['loanApplication'], operation: ['approve', 'reject'] },
		},
		options: [
			{
				displayName: 'Submit',
				name: 'submit',
				type: 'boolean',
				default: true,
				description:
					'Whether to submit the document (docstatus 1) after setting the status. An approved application only becomes a Loan once submitted, so turning this off leaves the origination halfway through.',
			},
		],
	},
	...getManyFields('loanApplication'),
];
