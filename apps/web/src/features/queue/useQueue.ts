import {
  assessAttention,
  isPlanStale,
  suggestAllocation,
  type Account,
  type Attention,
  type AttentionStatus,
  type Candidate,
  type Plan,
  type WorkbenchState,
} from '@rw/domain';
import { useParams } from 'react-router';
import { useWorkbench } from '../../app/store';
import { STATUS_ORDER } from '../../lib/status';

export interface QueueRow {
  account: Account;
  attention: Attention;
  plan?: Plan;
  planStale: boolean;
  /** Contract value as a share of the largest contract in the book, 0 to 1. */
  valueShare: number;
  /** Present when the account is competing for an intervention slot. */
  candidate?: Candidate;
}

export type SortKey = 'suggested' | 'renewal' | 'value';
export type StatusFilter = AttentionStatus | 'all';

export interface QueueQuery {
  search: string;
  status: StatusFilter;
  sort: SortKey;
}

export const SORT_LABELS: Record<SortKey, string> = {
  suggested: 'Attention status',
  renewal: 'Renewal date, soonest first',
  value: 'Contract value, largest first',
};

export const buildRows = (state: WorkbenchState): QueueRow[] => {
  const candidates = suggestAllocation(state);
  const largest = Math.max(1, ...state.accounts.map((a) => a.acvUsd));
  return state.accounts.map((account) => {
    const attention = assessAttention(account, state.sampleDay);
    const plan = state.plans[account.id];
    return {
      account,
      attention,
      plan,
      planStale: plan ? isPlanStale(plan, attention) : false,
      valueShare: account.acvUsd / largest,
      candidate: candidates.find((c) => c.account.id === account.id),
    };
  });
};

const byRenewal = (a: QueueRow, b: QueueRow) => a.attention.daysToRenewal - b.attention.daysToRenewal;
const byValue = (a: QueueRow, b: QueueRow) => b.account.acvUsd - a.account.acvUsd;

const SORTERS: Record<SortKey, (a: QueueRow, b: QueueRow) => number> = {
  // Inside "act now" the order matches the allocation suggestion: value, then date.
  suggested: (a, b) =>
    STATUS_ORDER.indexOf(a.attention.status) - STATUS_ORDER.indexOf(b.attention.status) ||
    (a.attention.status === 'act_now' ? byValue(a, b) || byRenewal(a, b) : byRenewal(a, b)),
  renewal: byRenewal,
  value: byValue,
};

export interface QueueView {
  rows: QueueRow[];
  /** Matches for the search alone, per status, to label the filter buttons. */
  counts: Record<StatusFilter, number>;
  total: number;
}

export const queryQueue = (all: QueueRow[], query: QueueQuery): QueueView => {
  const needle = query.search.trim().toLowerCase();
  const searched = needle
    ? all.filter(
        (r) =>
          r.account.name.toLowerCase().includes(needle) ||
          r.account.accountOwner.toLowerCase().includes(needle),
      )
    : all;
  const counts = { all: searched.length, act_now: 0, needs_info: 0, watch: 0, on_track: 0 };
  for (const row of searched) counts[row.attention.status] += 1;
  const rows = searched
    .filter((r) => query.status === 'all' || r.attention.status === query.status)
    .sort(SORTERS[query.sort]);
  return { rows, counts, total: all.length };
};

/**
 * The account on stage. On a wide screen the stage is never empty, so with no
 * account in the address it is the first one in the default order.
 */
export const useSelectedAccountId = (): string | undefined => {
  const { accountId } = useParams();
  const { state } = useWorkbench();
  if (accountId) return accountId;
  return [...buildRows(state)].sort(SORTERS.suggested)[0]?.account.id;
};
