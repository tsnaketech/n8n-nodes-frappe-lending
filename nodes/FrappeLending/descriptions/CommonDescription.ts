import type { INodeProperties } from 'n8n-workflow';

/**
 * Property factories shared by the ten resources: the CRUD operations are identical from
 * one doctype to the next, only the labels and the business fields differ.
 *
 * The option arrays are written out literally rather than composed at runtime — the n8n
 * ESLint rules read them statically and require them to be sorted alphabetically.
 */

/** Operations offered on a plain (non-submittable) resource whose document ID is supplied. */
export const DOCUMENT_OPERATIONS = ['get', 'update', 'delete'];

/** Same, for a submittable resource: Submit and Cancel also target a single document. */
export const SUBMITTABLE_DOCUMENT_OPERATIONS = ['get', 'update', 'delete', 'submit', 'cancel'];

/**
 * Removes fields from a shared list. Used to build "Additional Fields" (create) out of
 * the full list, excluding the fields already exposed at the top level because they are
 * required.
 */
export function omitFields(fields: INodeProperties[], names: string[]): INodeProperties[] {
	return fields.filter((field) => !names.includes(field.name));
}

/** The five CRUD operations, specialised for a given resource. */
export function operationsFor(resource: string, singular: string): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: `Create a new ${singular}`,
				action: `Create a ${singular}`,
			},
			{
				name: 'Delete',
				value: 'delete',
				description: `Supprimer un(e) ${singular}`,
				action: `Delete a ${singular}`,
			},
			{
				name: 'Get',
				value: 'get',
				description: `Retrieve a single ${singular}`,
				action: `Get a ${singular}`,
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: `Retrieve many ${singular}s`,
				action: `Get many ${singular}s`,
			},
			{
				name: 'Update',
				value: 'update',
				description: `Update an existing ${singular}`,
				action: `Update a ${singular}`,
			},
		],
		default: 'getAll',
	};
}

/**
 * CRUD plus the two `docstatus` transitions.
 *
 * This is the default shape in this node, unlike the other Frappe packages: almost every
 * lending doctype is submittable, and a draft accounting document has no effect. Creating a
 * `Loan Disbursement` moves no money until it is submitted, so Submit is not an extra —
 * it is the second half of the operation.
 */
export function submittableOperationsFor(resource: string, singular: string): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options: [
			{
				name: 'Cancel',
				value: 'cancel',
				description: `Annuler un(e) ${singular} soumis(e) (docstatus 2)`,
				action: `Cancel a ${singular}`,
			},
			{
				name: 'Create',
				value: 'create',
				description: `Create a new ${singular} as a draft`,
				action: `Create a ${singular}`,
			},
			{
				name: 'Delete',
				value: 'delete',
				description: `Supprimer un(e) ${singular}`,
				action: `Delete a ${singular}`,
			},
			{
				name: 'Get',
				value: 'get',
				description: `Retrieve a single ${singular}`,
				action: `Get a ${singular}`,
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: `Retrieve many ${singular}s`,
				action: `Get many ${singular}s`,
			},
			{
				name: 'Submit',
				value: 'submit',
				description: `Soumettre un(e) ${singular} (docstatus 1)`,
				action: `Submit a ${singular}`,
			},
			{
				name: 'Update',
				value: 'update',
				description: `Update an existing ${singular}`,
				action: `Update a ${singular}`,
			},
		],
		default: 'getAll',
	};
}

/**
 * CRUD, the two `docstatus` transitions, and the two approval actions.
 *
 * Only `Loan Application` uses this: it is the one doctype of the node whose lifecycle is
 * an approval workflow, with a `status` field at permlevel 1 — exactly the shape of
 * `Leave Application` in the Frappe HRMS node.
 */
export function approvalOperationsFor(resource: string, singular: string): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options: [
			{
				name: 'Approve',
				value: 'approve',
				description: `Approve a ${singular}. Do it on the draft: Frappe freezes the status as soon as it is submitted.`,
				action: `Approve a ${singular}`,
			},
			{
				name: 'Cancel',
				value: 'cancel',
				description: `Annuler un(e) ${singular} soumis(e) (docstatus 2)`,
				action: `Cancel a ${singular}`,
			},
			{
				name: 'Create',
				value: 'create',
				description: `Create a new ${singular} as a draft`,
				action: `Create a ${singular}`,
			},
			{
				name: 'Delete',
				value: 'delete',
				description: `Supprimer un(e) ${singular}`,
				action: `Delete a ${singular}`,
			},
			{
				name: 'Get',
				value: 'get',
				description: `Retrieve a single ${singular}`,
				action: `Get a ${singular}`,
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: `Retrieve many ${singular}s`,
				action: `Get many ${singular}s`,
			},
			{
				name: 'Reject',
				value: 'reject',
				description: `Reject a ${singular}. Do it on the draft: Frappe freezes the status as soon as it is submitted.`,
				action: `Reject a ${singular}`,
			},
			{
				name: 'Submit',
				value: 'submit',
				description: `Soumettre un(e) ${singular} (docstatus 1)`,
				action: `Submit a ${singular}`,
			},
			{
				name: 'Update',
				value: 'update',
				description: `Update an existing ${singular}`,
				action: `Update a ${singular}`,
			},
		],
		default: 'getAll',
	};
}

/**
 * Read-only resources.
 *
 * `Loan Repayment Schedule`, `Loan Interest Accrual` and `Loan Demand` are **generated** by
 * the lending app — respectively when a loan is submitted, by
 * `Process Loan Interest Accrual`, and by `Process Loan Demand`. Every amount they carry is
 * recomputed from the loan, its schedule and its accrual history. Writing one over REST
 * would either be overwritten by the next scheduled run or leave the loan's general ledger
 * inconsistent with its own child tables.
 */
export function readOperationsFor(resource: string, singular: string): INodeProperties {
	return {
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: [resource] } },
		options: [
			{
				name: 'Get',
				value: 'get',
				description: `Retrieve a single ${singular}`,
				action: `Get a ${singular}`,
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: `Retrieve many ${singular}s`,
				action: `Get many ${singular}s`,
			},
		],
		default: 'getAll',
	};
}

/**
 * Document identifier (Frappe's `name` field), required by every operation that targets a
 * single record.
 */
export function documentIdField(
	resource: string,
	description: string,
	operations: string[] = DOCUMENT_OPERATIONS,
): INodeProperties {
	return {
		displayName: 'Document ID',
		name: 'documentId',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: [resource], operation: operations } },
		description,
	};
}

/**
 * Pagination and read options for "Get Many".
 *
 * `returnAll` triggers automatic pagination through `limit_start`; otherwise `limit` is
 * sent as-is in `limit_page_length`.
 */
export function getManyFields(resource: string): INodeProperties[] {
	return [
		{
			displayName: 'Return All',
			name: 'returnAll',
			type: 'boolean',
			default: false,
			displayOptions: { show: { resource: [resource], operation: ['getAll'] } },
			description: 'Whether to return all results or only up to a given limit',
		},
		{
			displayName: 'Limit',
			name: 'limit',
			type: 'number',
			default: 50,
			typeOptions: { minValue: 1 },
			displayOptions: {
				show: { resource: [resource], operation: ['getAll'], returnAll: [false] },
			},
			description: 'Max number of results to return',
		},
		{
			displayName: 'Options',
			name: 'options',
			type: 'collection',
			placeholder: 'Add option',
			default: {},
			displayOptions: { show: { resource: [resource], operation: ['getAll'] } },
			options: [
				{
					displayName: 'Fields',
					name: 'fields',
					type: 'string',
					default: '',
					placeholder: 'name,applicant,loan_amount,status',
					description:
						'Comma-separated list of fields to return. A JSON array is accepted too. Frappe only returns "name" by default.',
				},
				{
					displayName: 'Filters (JSON)',
					name: 'filters',
					type: 'json',
					default: '',
					placeholder: '{"status": "Disbursed"}',
					description:
						'Filters in Frappe format: an object {"field": "value"} or an array [["field","operator","value"]], for example [["docstatus","=",1],["days_past_due",">",30]]',
				},
				{
					displayName: 'Offset',
					name: 'offset',
					type: 'number',
					default: 0,
					typeOptions: { minValue: 0 },
					description:
						'Number of records to skip (limit_start). Ignored when "Return All" is on.',
				},
				{
					displayName: 'Or Filters (JSON)',
					name: 'orFilters',
					type: 'json',
					default: '',
					placeholder: '[["status","=","Sanctioned"],["status","=","Partially Disbursed"]]',
					description: 'Filters combined with OR, same format as "Filters"',
				},
				{
					displayName: 'Sort Field',
					name: 'sortField',
					type: 'string',
					default: 'modified',
					description: 'Field to sort on (order_by)',
				},
				{
					displayName: 'Sort Order',
					name: 'sortOrder',
					type: 'options',
					options: [
						{ name: 'Ascending', value: 'asc' },
						{ name: 'Descending', value: 'desc' },
					],
					default: 'desc',
					description: 'Sens du tri',
				},
			],
		},
	];
}
