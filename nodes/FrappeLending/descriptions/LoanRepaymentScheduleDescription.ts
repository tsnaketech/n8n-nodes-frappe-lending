import type { INodeProperties } from 'n8n-workflow';

import { documentIdField, getManyFields } from './CommonDescription';

/**
 * `Loan Repayment Schedule` is exposed read-only, plus a Simulate operation.
 *
 * The schedule is **generated** when a `Loan` is submitted, and regenerated on every event
 * that changes the amortisation: a new tranche, a restructure, an advance payment, a
 * moratorium. Each regeneration marks the previous document `Outdated` and inserts a new
 * one — so a schedule is a snapshot, not a record you edit.
 *
 * The instalments themselves live in the `repayment_schedule` child table (doctype
 * `Repayment Schedule`), which the node returns as part of the document: use "Get" on one
 * schedule rather than "Get Many" with `fields`, since Frappe does not return child tables
 * in a list query.
 *
 * Practical filter: `[["loan","=","ACC-LOAN-2026-00001"],["status","=","Active"]]` gives the
 * schedule currently in force, as opposed to the outdated ones kept for audit.
 */
export const loanRepaymentScheduleDescription: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['loanRepaymentSchedule'] } },
		// Read-only, plus the one thing the REST API cannot express: **simulating** a schedule.
		// `lending.api.get_repayment_schedule` builds a `Loan Repayment Schedule` in memory, runs
		// its validation to produce the instalments, and returns them without inserting anything.
		// That is what lets a workflow quote a loan before any document exists.
		options: [
			{
				name: 'Get',
				value: 'get',
				description: 'Get a loan repayment schedule',
				action: 'Get a loan repayment schedule',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Get many loan repayment schedules',
				action: 'Get many loan repayment schedules',
			},
			{
				name: 'Simulate',
				value: 'simulate',
				description:
					'Compute a forecast schedule without creating anything, to price an offer. Requires the lending.api module, absent before version-16.',
				action: 'Simulate a loan repayment schedule',
			},
		],
		default: 'getAll',
	},
	{
		displayName: 'Loan Product Name or ID',
		name: 'loan_product',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getLoanProducts' },
		default: '',
		required: true,
		displayOptions: { show: { resource: ['loanRepaymentSchedule'], operation: ['simulate'] } },
		description:
			'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
	},
	{
		displayName: 'Loan Amount',
		name: 'loan_amount',
		type: 'number',
		default: 0,
		required: true,
		displayOptions: { show: { resource: ['loanRepaymentSchedule'], operation: ['simulate'] } },
		description: 'Amount to fund, in the company currency',
	},
	{
		displayName: 'Rate of Interest',
		name: 'rate_of_interest',
		type: 'number',
		default: 0,
		required: true,
		displayOptions: { show: { resource: ['loanRepaymentSchedule'], operation: ['simulate'] } },
		description:
			'Annual interest rate as a percentage. Unlike loan creation, the method does not take it from the product: it has to be provided.',
	},
	{
		displayName: 'Tenure',
		name: 'tenure',
		type: 'number',
		default: 12,
		required: true,
		displayOptions: { show: { resource: ['loanRepaymentSchedule'], operation: ['simulate'] } },
		description:
			'Number of instalments. The method always simulates in "Repay Over Number of Periods".',
	},
	{
		displayName: 'Simulation Options',
		name: 'simulationOptions',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['loanRepaymentSchedule'], operation: ['simulate'] } },
		options: [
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
				description: 'Instalment frequency. Frappe falls back to Monthly when the field is empty.',
			},
			{
				displayName: 'Repayment Start Date',
				name: 'repayment_start_date',
				type: 'dateTime',
				default: '',
				description: 'Date of the first instalment',
			},
		],
	},
	documentIdField(
		'loanRepaymentSchedule',
		'The Frappe record "name" field. For a repayment schedule it looks like LN-RS-2026-00001.',
		['get'],
		'LN-RS-2026-00001',
	),
	...getManyFields('loanRepaymentSchedule'),
];
