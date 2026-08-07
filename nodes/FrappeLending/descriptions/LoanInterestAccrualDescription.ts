import type { INodeProperties } from 'n8n-workflow';

import { documentIdField, getManyFields, readOperationsFor } from './CommonDescription';

/**
 * `Loan Interest Accrual` is exposed read-only.
 *
 * Accruals are posted by the scheduled job behind `Process Loan Interest Accrual`, which
 * walks every active loan and computes the interest owed for the elapsed period from the
 * schedule, the outstanding principal and the rate. Each one carries its own journal entry.
 *
 * Creating one over REST would post interest income Frappe has not accounted for, and the
 * next scheduled run would accrue the same period again — the loan's ledger and its accrual
 * history would stop agreeing. Read them; let the scheduler write them.
 *
 * Useful for reporting: `interest_type` separates `Normal Interest` from `Penal Interest`,
 * and `accrual_type` says what triggered the entry (`Regular`, `Repayment`, `Disbursement`,
 * an adjustment, or a refund).
 */
export const loanInterestAccrualDescription: INodeProperties[] = [
	readOperationsFor('loanInterestAccrual', 'loan interest accrual'),
	documentIdField(
		'loanInterestAccrual',
		'The Frappe record "name" field. For an interest accrual it looks like LM-LIA-00001.',
		['get'],
		'LM-LIA-00001',
	),
	...getManyFields('loanInterestAccrual'),
];
