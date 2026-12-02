import { ArrowUpDown, Search, SearchX } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { useWorkbench } from '../../app/store';
import { STATUS_META, STATUS_ORDER, STATUS_SHORT } from '../../lib/status';
import { Button } from '../../ui/atoms';
import { EmptyState } from '../../ui/molecules';
import { AccountRow } from './AccountRow';
import styles from './queue.module.css';
import {
  buildRows,
  queryQueue,
  SORT_LABELS,
  useSelectedAccountId,
  type QueueRow,
  type SortKey,
  type StatusFilter,
} from './useQueue';

const isSort = (value: string | null): value is SortKey => value !== null && value in SORT_LABELS;
const isStatus = (value: string | null): value is StatusFilter =>
  value === 'all' || (value !== null && value in STATUS_META);

export function AccountQueue() {
  const { state } = useWorkbench();
  const accountId = useSelectedAccountId();
  const [params, setParams] = useSearchParams();

  // Filters live in the address bar, so a reload or a shared link keeps them.
  const search = params.get('q') ?? '';
  const status: StatusFilter = isStatus(params.get('status')) ? (params.get('status') as StatusFilter) : 'all';
  const sort: SortKey = isSort(params.get('sort')) ? (params.get('sort') as SortKey) : 'suggested';

  /**
   * Filters live in the address bar. Changing the status or the sort runs
   * inside a view transition, so rows glide, enter and leave; typing in the
   * search box does not, because animating on every keystroke is noise.
   */
  const setParam = (key: string, value: string, fallback: string, animate = false) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === fallback) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true, viewTransition: animate },
    );

  const all = useMemo(() => buildRows(state), [state]);
  const view = useMemo(() => queryQueue(all, { search, status, sort }), [all, search, status, sort]);
  const queryString = params.toString() ? `?${params.toString()}` : '';
  const filtered = search !== '' || status !== 'all';

  const renderRows = (rows: QueueRow[]) => (
    <ul className={styles.rows}>
      {rows.map((row) => (
        <AccountRow key={row.account.id} row={row} search={queryString} selected={row.account.id === accountId} />
      ))}
    </ul>
  );

  return (
    <>
      <div className={styles.toolbar} role="search" aria-label="Filter accounts">
        <div className={styles.searchRow}>
          <div className={styles.searchWrap}>
            <Search aria-hidden />
            <label className="sr-only" htmlFor="queue-search">
              Search accounts by name or owner
            </label>
            <input
              id="queue-search"
              type="search"
              className={styles.search}
              placeholder="Search accounts"
              value={search}
              onChange={(event) => setParam('q', event.target.value, '')}
            />
          </div>
          <span className={styles.sort} title={`Sorted by ${SORT_LABELS[sort].toLowerCase()}`}>
            <ArrowUpDown aria-hidden />
            <select
              className={styles.sortSelect}
              aria-label="Sort accounts by"
              value={sort}
              onChange={(event) => setParam('sort', event.target.value, 'suggested', true)}
            >
              {Object.entries(SORT_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </span>
        </div>
        <div className={styles.statusFilters} role="group" aria-label="Attention status">
          {(['all', ...STATUS_ORDER] as StatusFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              className={styles.filter}
              aria-pressed={status === key}
              aria-label={key === 'all' ? 'All' : STATUS_META[key].label}
              onClick={() => setParam('status', key, 'all', true)}
            >
              {key === 'all' ? 'All' : STATUS_SHORT[key]}
              <span className={styles.filterCount}>{view.counts[key]}</span>
            </button>
          ))}
        </div>
        <span className="sr-only" aria-live="polite">
          {view.rows.length} of {view.total} accounts shown
        </span>
      </div>

      {view.rows.length === 0 ? (
        <div className={styles.empty}>
          <EmptyState
            icon={<SearchX />}
            title="No accounts match"
            action={
              filtered && (
                <Button onClick={() => setParams({}, { replace: true, viewTransition: true })}>
                  Clear search and filters
                </Button>
              )
            }
          >
            {search
              ? `Nothing matches "${search}"${status !== 'all' ? ` in ${STATUS_META[status].label}` : ''}.`
              : `No account is in ${status !== 'all' ? STATUS_META[status].label : 'the queue'} right now.`}
          </EmptyState>
        </div>
      ) : (
        <div className={styles.list}>
          {sort === 'suggested'
            ? STATUS_ORDER.map((key) => {
                const rows = view.rows.filter((r) => r.attention.status === key);
                if (rows.length === 0) return null;
                return (
                  <section key={key} className={styles.group} aria-label={STATUS_META[key].label}>
                    <div className={styles.groupHead} title={STATUS_META[key].blurb}>
                      <h3 className={styles.groupTitle}>{STATUS_META[key].label}</h3>
                      <span className={styles.groupCount} aria-hidden>
                        {rows.length}
                      </span>
                    </div>
                    {renderRows(rows)}
                  </section>
                );
              })
            : renderRows(view.rows)}
        </div>
      )}
    </>
  );
}
