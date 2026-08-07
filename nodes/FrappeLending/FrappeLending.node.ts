import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodeListSearchResult,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	LOAN_APPLICATION_REQUIRED_ON_CREATE,
	LOAN_DISBURSEMENT_REQUIRED_ON_CREATE,
	LOAN_PRODUCT_REQUIRED_ON_CREATE,
	LOAN_REPAYMENT_REQUIRED_ON_CREATE,
	LOAN_REQUIRED_ON_CREATE,
	LOAN_SECURITY_REQUIRED_ON_CREATE,
	LOAN_WRITE_OFF_REQUIRED_ON_CREATE,
	loanApplicationDescription,
	loanDemandDescription,
	loanDescription,
	loanDisbursementDescription,
	loanInterestAccrualDescription,
	loanProductDescription,
	loanRepaymentDescription,
	loanRepaymentScheduleDescription,
	loanSecurityDescription,
	loanWriteOffDescription,
} from './descriptions';
import {
	frappeApiRequest,
	frappeApiRequestAllItems,
	frappeMethodRequest,
} from './GenericFunctions';
import { DATE_FIELD_KINDS, getDoctype } from './types';
import type { DateKind, FrappeLendingResource } from './types';

/** Date or datetime carrying no timezone: `2026-08-15`, `2026-08-15T17:00:00`. */
const NAIVE_DATE_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2}))?)?$/;

/**
 * Fields each resource exposes at the top level on create, outside the collection.
 *
 * Composed from the lists the descriptions declare rather than restated here: the two
 * used to be written twice and had already drifted apart in order.
 */
const REQUIRED_ON_CREATE: Record<string, string[]> = {
	loan: LOAN_REQUIRED_ON_CREATE,
	loanApplication: LOAN_APPLICATION_REQUIRED_ON_CREATE,
	loanDisbursement: LOAN_DISBURSEMENT_REQUIRED_ON_CREATE,
	loanProduct: LOAN_PRODUCT_REQUIRED_ON_CREATE,
	loanRepayment: LOAN_REPAYMENT_REQUIRED_ON_CREATE,
	loanSecurity: LOAN_SECURITY_REQUIRED_ON_CREATE,
	loanWriteOff: LOAN_WRITE_OFF_REQUIRED_ON_CREATE,
};

/**
 * Formats an instant as wall-clock time in a given timezone.
 *
 * `toISOString()` would yield UTC, which is wrong here: Frappe stores *naive* datetimes,
 * interpreted in the site's timezone. A repayment received at 09:00 in Paris must therefore
 * be sent as `09:00:00`, not `07:00:00` — and on a loan, an hour is not cosmetic: the value
 * date is what the interest accrual is computed from.
 */
function formatInTimeZone(date: Date, timeZone: string, withTime: boolean): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		...(withTime
			? ({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' } as const)
			: {}),
	}).formatToParts(date);

	const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
	const day = `${part('year')}-${part('month')}-${part('day')}`;

	return withTime ? `${day} ${part('hour')}:${part('minute')}:${part('second')}` : day;
}

/**
 * n8n returns dateTime fields as ISO 8601; Frappe expects `YYYY-MM-DD` for a Date field
 * and `YYYY-MM-DD HH:mm:ss` for a Datetime field, both expressed in the site's timezone.
 *
 * A value carrying a timezone (`...Z` or `...+02:00`) is converted to `timeZone`, that of
 * the n8n workflow. A value that is already naive is passed through untouched: the user
 * entered wall-clock time, and reinterpreting it would shift it.
 *
 * `kinds` is resource-scoped, not global — see `DATE_FIELD_KINDS` in `types.ts`. The same
 * `posting_date` is a Date on a `Loan` and a Datetime on a `Loan Repayment`.
 */
function normalizeDates(
	fields: IDataObject,
	kinds: Record<string, DateKind>,
	timeZone: string,
): IDataObject {
	const normalized: IDataObject = {};

	for (const [key, value] of Object.entries(fields)) {
		const kind = kinds[key];

		if (typeof value === 'string' && value !== '' && kind !== undefined) {
			const isDatetime = kind === 'datetime';
			const naive = NAIVE_DATE_PATTERN.exec(value);
			if (naive !== null) {
				const [, day, time, seconds] = naive;
				normalized[key] =
					isDatetime && time !== undefined ? `${day} ${time}:${seconds ?? '00'}` : day;
				continue;
			}

			const parsed = new Date(value);
			if (!Number.isNaN(parsed.getTime())) {
				normalized[key] = formatInTimeZone(parsed, timeZone, isDatetime);
				continue;
			}
		}

		normalized[key] = value;
	}

	return normalized;
}

/** Parses a JSON parameter entered in the UI, tolerating an expression that already produced an object. */
function parseJsonParameter(
	context: IExecuteFunctions,
	value: unknown,
	parameterName: string,
	itemIndex: number,
): IDataObject | unknown[] | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'object') return value as IDataObject | unknown[];

	if (typeof value !== 'string') return undefined;

	try {
		return JSON.parse(value) as IDataObject | unknown[];
	} catch {
		throw new NodeOperationError(
			context.getNode(),
			`Parameter "${parameterName}" is not valid JSON: ${value}`,
			{
				itemIndex,
				description:
					'Expected an object {"field": "value"} or an array [["field","operator","value"]].',
			},
		);
	}
}

/** Accepts "name,status" as ["name","status"]. */
function parseFieldList(value: string): string[] {
	const trimmed = value.trim();
	if (trimmed.startsWith('[')) {
		return JSON.parse(trimmed) as string[];
	}
	return trimmed
		.split(',')
		.map((field) => field.trim())
		.filter((field) => field.length > 0);
}

/** Documents fetched per page by the "Document" locator. It asks for more through its token. */
const SEARCH_PAGE_SIZE = 50;

/**
 * Field carrying the human-readable label of a resource, when `name` is not already it.
 *
 * Most doctypes here are autonamed with a series or a hash, so a list of bare `name` values
 * would be unusable. Exceptions, left out on purpose: none — every Lending doctype is autonamed with a series or an opaque code.
 *
 * A wrong entry does not break the picker: `searchDocuments` retries on `name` alone when
 * Frappe rejects the field, so the list degrades to identifiers instead of erroring.
 */
const TITLE_FIELD_BY_RESOURCE: Partial<Record<FrappeLendingResource, string>> = {
	loan: 'applicant',
	loanApplication: 'applicant',
	loanDemand: 'applicant',
	loanDisbursement: 'applicant',
	loanInterestAccrual: 'applicant',
	loanProduct: 'product_name',
	loanRepayment: 'applicant',
	loanRepaymentSchedule: 'loan',
	loanSecurity: 'loan_security_name',
	loanWriteOff: 'applicant',
};

/** Escapes the LIKE wildcards Frappe forwards to SQL, so a literal `%` searches for `%`. */
function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * Lists the documents of one doctype, filtered server-side.
 *
 * A plain dropdown is not an option: these doctypes grow without bound, so Frappe does the
 * filtering and the node only pages through the answer.
 */
async function searchIn(
	this: ILoadOptionsFunctions,
	doctype: string,
	titleField: string | undefined,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const start = Number(paginationToken ?? 0);

	const query = (title: string | undefined): IDataObject => {
		const qs: IDataObject = {
			fields: title === undefined ? ['name'] : ['name', title],
			order_by: 'modified desc',
			limit_start: start,
			limit_page_length: SEARCH_PAGE_SIZE,
		};

		if (filter) {
			const pattern = `%${escapeLike(filter)}%`;
			// On a titled doctype the search has to match either side: nobody looks a record up
			// by the identifier Frappe gave it.
			qs.or_filters =
				title === undefined
					? [['name', 'like', pattern]]
					: [
							['name', 'like', pattern],
							[title, 'like', pattern],
						];
		}

		return qs;
	};

	const fetch = async (title: string | undefined): Promise<IDataObject[]> =>
		await frappeApiRequest.call<
			ILoadOptionsFunctions,
			[IHttpRequestMethods, string, IDataObject, IDataObject, number],
			Promise<IDataObject[]>
		>(this, 'GET', `/api/resource/${encodeURIComponent(doctype)}`, {}, query(title), 0);

	let effectiveTitle = titleField;
	let documents: IDataObject[];
	if (effectiveTitle === undefined) {
		documents = await fetch(undefined);
	} else {
		try {
			documents = await fetch(effectiveTitle);
		} catch {
			// The title field is a mapping, not a contract: a customised doctype, or a Frappe
			// version that renamed it, makes the query fail. Falling back to `name` keeps the
			// picker usable rather than turning a cosmetic detail into a blocking error. The
			// retry cannot fail for the same reason, so the error it may raise is the real one.
			effectiveTitle = undefined;
			documents = await fetch(undefined);
		}
	}

	return {
		results: documents.map((document) => {
			const name = String(document.name);
			const title = effectiveTitle === undefined ? undefined : document[effectiveTitle];
			return {
				name: typeof title === 'string' && title !== '' ? `${name} — ${title}` : name,
				value: name,
			};
		}),
		// A short page is the last one; returning no token stops the locator from asking again.
		paginationToken:
			documents.length === SEARCH_PAGE_SIZE ? String(start + SEARCH_PAGE_SIZE) : undefined,
	};
}

/**
 * Lists the documents of the resource currently selected — the "Document" locator.
 *
 * The doctype comes from the `resource` parameter rather than from one of its own: that
 * mapping is what this node knows and the generic Frappe node does not.
 */
export async function searchDocuments(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const resource = this.getNodeParameter('resource') as string;
	return await searchIn.call(
		this,
		getDoctype(resource),
		TITLE_FIELD_BY_RESOURCE[resource as FrappeLendingResource],
		filter,
		paginationToken,
	);
}

/**
 * Builds the search method of a Link field, bound to the doctype that field points at.
 *
 * One method per target doctype, and not a single generic one, because n8n names the method
 * in the field (`searchListMethod`) and calls it with nothing but the filter and the
 * pagination token — it never says which field asked. `searchDocuments` gets away with a
 * single method only because it can read the `resource` parameter.
 */
function linkSearch(doctype: string, titleField?: string) {
	return async function (
		this: ILoadOptionsFunctions,
		filter?: string,
		paginationToken?: string,
	): Promise<INodeListSearchResult> {
		return await searchIn.call(this, doctype, titleField, filter, paginationToken);
	};
}

/**
 * Builds the dropdown method of a Link field pointing at a configuration doctype.
 *
 * Everything is fetched in one call — `limit_page_length: 0` — which is why this is reserved
 * for lists an administrator maintains: a few dozen rows at most. Anything fed by daily
 * activity gets `linkSearch` instead, so the filtering stays on Frappe's side.
 *
 * `labelField` is for the doctypes autonamed after a code: `Loan Product` is its
 * `product_code`, so the raw list would read `ZZ-R668593`. Like the search, a rejected label
 * falls back to `name` alone rather than breaking the dropdown.
 */
function linkOptions(
	doctype: string,
	{ filters = {}, labelField }: { filters?: IDataObject; labelField?: string } = {},
) {
	return async function (this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
		const fetch = async (label: string | undefined): Promise<IDataObject[]> => {
			const records = await frappeApiRequest.call<
				ILoadOptionsFunctions,
				[IHttpRequestMethods, string, IDataObject, IDataObject, number],
				Promise<IDataObject[]>
			>(
				this,
				'GET',
				`/api/resource/${encodeURIComponent(doctype)}`,
				{},
				{
					fields: label === undefined ? ['name'] : ['name', label],
					filters,
					limit_page_length: 0,
				},
				0,
			);

			return Array.isArray(records) ? records : [];
		};

		let effectiveLabel = labelField;
		let records: IDataObject[];
		if (effectiveLabel === undefined) {
			records = await fetch(undefined);
		} else {
			try {
				records = await fetch(effectiveLabel);
			} catch {
				effectiveLabel = undefined;
				records = await fetch(undefined);
			}
		}

		return records
			.map((record) => {
				const name = String(record.name);
				const label = effectiveLabel === undefined ? undefined : record[effectiveLabel];
				return {
					name: typeof label === 'string' && label !== '' ? `${name} — ${label}` : name,
					value: name,
				};
			})
			.sort((a, b) => a.name.localeCompare(b.name));
	};
}

/**
 * Replaces the resource-locator objects a collection carries with the identifiers they hold.
 *
 * A locator is stored as `{ __rl: true, mode, value }`. Reading a whole collection with
 * `getNodeParameter('additionalFields', i)` returns those objects untouched: n8n only
 * unwraps a locator when the parameter is addressed by its own path with
 * `extractValue: true`, which would mean one call per field. Spreading the collection into
 * the request body without this would send Frappe an object where it expects a name.
 *
 * Only the stored `value` is taken. That is exact here because the manual mode of these
 * locators is a plain string with no `extractValue` regex of its own — the day one gains
 * one, it has to be read through `getNodeParameter` instead.
 */
function unwrapResourceLocators(collection: IDataObject): IDataObject {
	const unwrapped: IDataObject = {};

	for (const [key, value] of Object.entries(collection)) {
		const isLocator =
			value !== null && typeof value === 'object' && '__rl' in (value as IDataObject);
		unwrapped[key] = isLocator ? ((value as IDataObject).value as IDataObject[string]) : value;
	}

	return unwrapped;
}

export class FrappeLending implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Frappe Lending',
		name: 'frappeLending',
		// Frappe Lending logo: opaque green #61a85f badge with the glyph knocked out in white.
		// A single file, hence the same green on both themes, by choice: the badge carries its
		// own background and holds contrast on light as well as dark.
		//
		// `icon-prefer-themed-variants` is silenced rather than worked around: the rule only
		// checks that `icon` is not a string literal, it never compares the two files, so the
		// { light, dark } form with the same path twice would satisfy it without changing a
		// single pixel on screen.
		//
		// Should monochrome variants ever be reintroduced: in n8n the key names the UI
		// theme, not the ink colour. A white icon belongs under `dark`, a black one under
		// `light` — the other way round makes them invisible.
		// eslint-disable-next-line @n8n/community-nodes/icon-prefer-themed-variants
		icon: 'file:../../icons/frappe-lending.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Drive Frappe Lending products, applications, loans, disbursements and repayments',
		defaults: {
			name: 'Frappe Lending',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'frappeApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Loan', value: 'loan' },
					{ name: 'Loan Application', value: 'loanApplication' },
					// `Loan Demand` only exists from Frappe Lending version-16 onwards: on a
					// version-15 the resource answers "DocType Loan Demand not found".
					{ name: 'Loan Demand', value: 'loanDemand' },
					{ name: 'Loan Disbursement', value: 'loanDisbursement' },
					{ name: 'Loan Interest Accrual', value: 'loanInterestAccrual' },
					{ name: 'Loan Product', value: 'loanProduct' },
					{ name: 'Loan Repayment', value: 'loanRepayment' },
					{ name: 'Loan Repayment Schedule', value: 'loanRepaymentSchedule' },
					{ name: 'Loan Security', value: 'loanSecurity' },
					{ name: 'Loan Write Off', value: 'loanWriteOff' },
				],
				default: 'loan',
			},
			...loanProductDescription,
			...loanApplicationDescription,
			...loanDescription,
			...loanDisbursementDescription,
			...loanRepaymentDescription,
			...loanRepaymentScheduleDescription,
			...loanInterestAccrualDescription,
			...loanDemandDescription,
			...loanSecurityDescription,
			...loanWriteOffDescription,
		],
	};

	methods = {
		listSearch: {
			searchDocuments,
			// Doctypes fed by daily activity, so the filtering stays server-side. A title
			// field is given only where `name` is not readable on its own.
			searchAccount: linkSearch('Account'),
			searchBankAccount: linkSearch('Bank Account'),
			searchCountry: linkSearch('Country'),
			searchLoan: linkSearch('Loan', 'applicant'),
			searchLoanDisbursement: linkSearch('Loan Disbursement', 'applicant'),
		},
		loadOptions: {
			// Configuration doctypes: an administrator maintains them, so the whole list fits.
			getCompanies: linkOptions('Company'),
			getCostCenters: linkOptions('Cost Center'),
			getDemandOffsetOrders: linkOptions('Loan Demand Offset Order'),
			getLoanCategories: linkOptions('Loan Category'),
			getLoanPartners: linkOptions('Loan Partner'),
			getLoanProducts: linkOptions('Loan Product', { labelField: 'product_name' }),
			getLoanPurposes: linkOptions('Loan Purpose'),
			getLoanSecurityTypes: linkOptions('Loan Security Type'),
			getModesOfPayment: linkOptions('Mode of Payment'),
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const doctype = getDoctype(resource);
		const basePath = `/api/resource/${encodeURIComponent(doctype)}`;
		const timeZone = this.getTimezone();
		const dateKinds = DATE_FIELD_KINDS[resource as FrappeLendingResource] ?? {};

		for (let i = 0; i < items.length; i++) {
			try {
				if (operation === 'create' || operation === 'update') {
					const collectionName = operation === 'create' ? 'additionalFields' : 'updateFields';
					const collected = unwrapResourceLocators(
						this.getNodeParameter(collectionName, i, {}) as IDataObject,
					);

					let body: IDataObject = { ...collected };

					// Required fields are exposed at the top level, outside the collection.
					if (operation === 'create') {
						for (const field of REQUIRED_ON_CREATE[resource] ?? []) {
							// `extractValue` because several of these are Link fields, now resource
							// locators: read without it they arrive as `{ __rl, mode, value }`.
							body[field] = this.getNodeParameter(field, i, undefined, { extractValue: true });
						}
					}

					body = normalizeDates(body, dateKinds, timeZone);

					if (operation === 'create') {
						const created = await frappeApiRequest.call(this, 'POST', basePath, body, {}, i);
						returnData.push({ json: created as IDataObject, pairedItem: { item: i } });
					} else {
						const documentId = this.getNodeParameter('documentId', i, undefined, {
							extractValue: true,
						}) as string;
						const updated = await frappeApiRequest.call(
							this,
							'PUT',
							`${basePath}/${encodeURIComponent(documentId)}`,
							body,
							{},
							i,
						);
						returnData.push({ json: updated as IDataObject, pairedItem: { item: i } });
					}
				} else if (operation === 'get') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					const document = await frappeApiRequest.call(
						this,
						'GET',
						`${basePath}/${encodeURIComponent(documentId)}`,
						{},
						{},
						i,
					);
					returnData.push({ json: document as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'delete') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					await frappeApiRequest.call(
						this,
						'DELETE',
						`${basePath}/${encodeURIComponent(documentId)}`,
						{},
						{},
						i,
					);
					returnData.push({
						json: { success: true, doctype, name: documentId },
						pairedItem: { item: i },
					});
				} else if (operation === 'submit') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					const path = `${basePath}/${encodeURIComponent(documentId)}`;

					// `frappe.client.submit` takes the whole document, not a reference: server-side it
					// does `frappe.get_doc(doc)`, which builds an object from the dict it is given
					// rather than loading one. Hence the read-back — which also lets us refuse a
					// second submit with a message that says what is actually wrong.
					const current = (await frappeApiRequest.call(
						this,
						'GET',
						path,
						{},
						{},
						i,
					)) as IDataObject;

					const docstatus = Number(current.docstatus ?? 0);
					if (docstatus !== 0) {
						throw new NodeOperationError(
							this.getNode(),
							docstatus === 1
								? `Document ${documentId} is already submitted`
								: `Document ${documentId} is cancelled: it can no longer be submitted`,
							{
								itemIndex: i,
								description:
									'A cancelled document cannot be resubmitted. It has to be amended from Frappe, which creates a new draft linked to the previous one.',
							},
						);
					}

					const submitted = await frappeMethodRequest.call(
						this,
						'frappe.client.submit',
						{ doc: current },
						i,
					);
					returnData.push({ json: submitted as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'cancel') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;

					const current = (await frappeApiRequest.call(
						this,
						'GET',
						`${basePath}/${encodeURIComponent(documentId)}`,
						{},
						{},
						i,
					)) as IDataObject;

					const docstatus = Number(current.docstatus ?? 0);
					if (docstatus !== 1) {
						throw new NodeOperationError(
							this.getNode(),
							docstatus === 0
								? `Document ${documentId} is a draft: there is nothing to cancel`
								: `Document ${documentId} is already cancelled`,
							{
								itemIndex: i,
								description:
									'Only a submitted document (docstatus 1) can be cancelled. A draft is removed with the Delete operation.',
							},
						);
					}

					// Cancelling a lending document unwinds its general ledger entries, and Frappe
					// refuses when a later document depends on it — a disbursement cannot be cancelled
					// while a repayment sits on top of it. That error comes back as-is.
					const cancelled = await frappeMethodRequest.call(
						this,
						'frappe.client.cancel',
						{ doctype, name: documentId },
						i,
					);
					returnData.push({ json: cancelled as IDataObject, pairedItem: { item: i } });
				} else if (
					operation === 'getDueDetails' ||
					operation === 'requestClosure' ||
					operation === 'applyCharge' ||
					operation === 'simulate'
				) {
					// The four business endpoints the `lending` app whitelists on top of the REST API.
					// They compute rather than store: `get_due_details` and `get_repayment_schedule`
					// insert nothing at all, and both answer through the `{ "message": ... }` envelope
					// that `frappeMethodRequest` unwraps.
					let method: string;
					let args: IDataObject;

					if (operation === 'simulate') {
						const options = this.getNodeParameter('simulationOptions', i, {}) as IDataObject;
						method = 'lending.api.get_repayment_schedule';
						args = {
							loan_product: this.getNodeParameter('loan_product', i),
							loan_amount: this.getNodeParameter('loan_amount', i),
							rate_of_interest: this.getNodeParameter('rate_of_interest', i),
							tenure: this.getNodeParameter('tenure', i),
							...options,
						};
					} else {
						const documentId = this.getNodeParameter('documentId', i, undefined, {
							extractValue: true,
						}) as string;

						if (operation === 'getDueDetails') {
							method = 'lending.api.get_due_details';
							args = {
								loan: documentId,
								as_on_date: this.getNodeParameter('as_on_date', i),
							};
							const disbursement = this.getNodeParameter('loan_disbursement', i, '') as string;
							if (disbursement !== '') args.loan_disbursement = disbursement;
						} else if (operation === 'applyCharge') {
							const options = this.getNodeParameter('chargeOptions', i, {}) as IDataObject;
							method = 'lending.api.apply_charge';
							args = {
								loan: documentId,
								charge_type: this.getNodeParameter('charge_type', i),
								based_on: this.getNodeParameter('based_on', i),
								...options,
							};
						} else {
							const options = this.getNodeParameter('closureOptions', i, {}) as IDataObject;
							// Not under `lending.api`: closure lives on the Loan controller itself.
							method = 'lending.loan_management.doctype.loan.loan.request_loan_closure';
							args = {
								loan: documentId,
								...options,
								// The method takes an int, not a bool — Frappe's `cint()` accepts both,
								// but being explicit keeps the payload readable in the request log.
								auto_close: options.auto_close === true ? 1 : 0,
							};
						}
					}

					const result = await frappeMethodRequest.call(
						this,
						method,
						normalizeDates(args, dateKinds, timeZone),
						i,
					);

					// `get_repayment_schedule` answers with a `repayment_periods` array. Splitting it
					// into one n8n item per instalment is what makes the result usable downstream —
					// a single item holding an array would need a Split Out node behind every call.
					const periods = (result as IDataObject)?.repayment_periods;
					if (operation === 'simulate' && Array.isArray(periods)) {
						const summary = { ...(result as IDataObject) };
						delete summary.repayment_periods;
						for (const period of periods as IDataObject[]) {
							returnData.push({ json: { ...summary, ...period }, pairedItem: { item: i } });
						}
					} else {
						returnData.push({ json: result as IDataObject, pairedItem: { item: i } });
					}
				} else if (operation === 'approve' || operation === 'reject') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					const approvalOptions = this.getNodeParameter('approvalOptions', i, {}) as IDataObject;
					const status = operation === 'approve' ? 'Approved' : 'Rejected';
					const path = `${basePath}/${encodeURIComponent(documentId)}`;

					// The document is read back first, both to know its docstatus and because
					// `frappe.client.submit` needs the whole document, not a patch.
					const current = (await frappeApiRequest.call(
						this,
						'GET',
						path,
						{},
						{},
						i,
					)) as IDataObject;

					// `Loan Application` declares **no** `allow_on_submit` field at all on version-16,
					// `status` included. Frappe therefore freezes the status as soon as the document is
					// submitted, and answers "Not allowed to change Status after submission from Open
					// to Approved" to a plain PUT. The decision has to be taken on the draft, before
					// submission.
					//
					// (A version-15 carried `allow_on_submit` on this field and tolerated approving
					// after the fact; that is no longer true.)
					const docstatus = Number(current.docstatus ?? 0);
					if (docstatus !== 0) {
						throw new NodeOperationError(
							this.getNode(),
							docstatus === 2
								? `Application ${documentId} is cancelled: its status can no longer be changed`
								: `Application ${documentId} is already submitted: its status can no longer be changed`,
							{
								itemIndex: i,
								description:
									docstatus === 2
										? 'Frappe freezes the fields of a cancelled document. It has to be amended to start again from a draft.'
										: 'On version-16, "status" is not allow_on_submit on Loan Application: Frappe refuses any change after submission. Approve or reject the application while it is still a draft — the "Submit" option of this operation chains both in a single call.',
							},
						);
					}

					const changes: IDataObject = { status };

					// On a draft, the `submit` option chains decision and submission: an approved
					// application only becomes a `Loan` once it is submitted.
					const shouldSubmit = approvalOptions.submit !== false;

					const result = shouldSubmit
						? await frappeMethodRequest.call(
								this,
								'frappe.client.submit',
								{ doc: { ...current, ...changes } },
								i,
							)
						: await frappeApiRequest.call(this, 'PUT', path, changes, {}, i);

					returnData.push({ json: result as IDataObject, pairedItem: { item: i } });
				} else if (operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					const options = this.getNodeParameter('options', i, {}) as IDataObject;

					const qs: IDataObject = {};

					// Without `fields`, Frappe returns the `name` column only.
					qs.fields =
						typeof options.fields === 'string' && options.fields.trim() !== ''
							? parseFieldList(options.fields)
							: ['*'];

					const filters = parseJsonParameter(this, options.filters, 'Filters (JSON)', i);
					if (filters !== undefined) qs.filters = filters;

					const orFilters = parseJsonParameter(this, options.orFilters, 'Or Filters (JSON)', i);
					if (orFilters !== undefined) qs.or_filters = orFilters;

					if (typeof options.sortField === 'string' && options.sortField.trim() !== '') {
						const sortOrder = (options.sortOrder as string) ?? 'desc';
						qs.order_by = `${options.sortField.trim()} ${sortOrder}`;
					}

					let records: IDataObject[];
					if (returnAll) {
						records = await frappeApiRequestAllItems.call(this, basePath, qs, i);
					} else {
						qs.limit_page_length = this.getNodeParameter('limit', i) as number;
						qs.limit_start = (options.offset as number) ?? 0;
						records = await frappeApiRequest.call<
							IExecuteFunctions,
							Parameters<typeof frappeApiRequest>,
							Promise<IDataObject[]>
						>(this, 'GET', basePath, {}, qs, i);
					}

					for (const record of records) {
						returnData.push({ json: record, pairedItem: { item: i } });
					}
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`The operation "${operation}" is not supported`,
						{ itemIndex: i },
					);
				}
			} catch (error) {
				// frappeApiRequest already throws a NodeApiError carrying the Frappe message;
				// only unexpected errors get wrapped here.
				const nodeError =
					error instanceof NodeApiError || error instanceof NodeOperationError
						? error
						: new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });

				if (this.continueOnFail()) {
					returnData.push({
						json: { error: nodeError.message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw nodeError;
			}
		}

		return [returnData];
	}
}
