import {
  assessAttention,
  describeReading,
  known,
  SIGNAL_KEYS,
  SIGNAL_LABELS,
  unknown,
  type Account,
  type Attention,
  type SignalKey,
  type SignalUpdate,
} from '@rw/domain';
import { Check, CircleHelp, Pencil, TrendingDown, TrendingUp, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useMoment, useWorkbench } from '../../app/store';
import { cx } from '../../lib/format';
import { STATUS_META } from '../../lib/status';
import { Button, SelectField, TextField } from '../../ui/atoms';
import { Callout, momentStyles, Section, Sheet, SIGNAL_ICONS, useToast } from '../../ui/molecules';
import styles from './account.module.css';

const UNKNOWN = 'unknown';

/** What the editor holds while the manager is typing. */
interface Draft {
  choice: string;
  pct: string;
  severity: 'critical' | 'standard';
  text: string;
  reason: string;
}

const CHOICES: Record<SignalKey, Array<[string, string]>> = {
  adoption: [
    ['known', 'A reading is available'],
    [UNKNOWN, 'Unknown: no reading available'],
  ],
  support: [
    ['none', 'No unresolved issue'],
    ['open', 'Open issue'],
    ['resolved', 'Resolved issue'],
    [UNKNOWN, 'Unknown: status not available'],
  ],
  sponsor: [
    ['positive', 'Positive'],
    ['neutral', 'Neutral'],
    ['negative', 'Negative'],
    ['unreachable', 'Unreachable'],
    [UNKNOWN, 'Unknown: no recent contact'],
  ],
  budget: [
    ['no_blocker_reported', 'No blocker reported'],
    ['approval_pending', 'Approval pending'],
    ['approved', 'Approved'],
    [UNKNOWN, 'Unknown: not discussed'],
  ],
};

const toDraft = (account: Account, key: SignalKey): Draft => {
  const base: Draft = { choice: UNKNOWN, pct: '', severity: 'standard', text: '', reason: '' };
  const { adoption, support, sponsor, budget } = account.signals;
  switch (key) {
    case 'adoption':
      return adoption.kind === 'known'
        ? { ...base, choice: 'known', pct: String(adoption.value.currentPct) }
        : { ...base, reason: adoption.reason };
    case 'support':
      return support.kind === 'known'
        ? {
            ...base,
            choice: support.value.state,
            severity: support.value.severity ?? 'standard',
            text: support.value.summary ?? '',
          }
        : { ...base, reason: support.reason };
    case 'sponsor':
      return sponsor.kind === 'known'
        ? { ...base, choice: sponsor.value.stance, text: sponsor.value.note ?? '' }
        : { ...base, reason: sponsor.reason };
    default:
      return budget.kind === 'known' ? { ...base, choice: budget.value.state } : { ...base, reason: budget.reason };
  }
};

/** Turn the form into a domain update, or explain what is wrong with it. */
const toUpdate = (key: SignalKey, draft: Draft): SignalUpdate | string => {
  if (draft.choice === UNKNOWN) {
    if (!draft.reason.trim()) return 'Say why the reading is not available.';
    return { signal: key, reading: unknown(draft.reason.trim()) } as SignalUpdate;
  }
  const text = draft.text.trim();
  switch (key) {
    case 'adoption': {
      if (draft.pct.trim() === '') return 'Enter a percentage, or mark the reading as unknown.';
      return { signal: key, reading: known({ currentPct: Number(draft.pct) }) };
    }
    case 'support': {
      const state = draft.choice as 'none' | 'open' | 'resolved';
      return {
        signal: key,
        reading: known(
          state === 'none' ? { state } : { state, severity: draft.severity, ...(text ? { summary: text } : {}) },
        ),
      };
    }
    case 'sponsor':
      return {
        signal: key,
        reading: known({
          stance: draft.choice as 'positive' | 'neutral' | 'negative' | 'unreachable',
          ...(text ? { note: text } : {}),
        }),
      };
    default:
      return {
        signal: key,
        reading: known({ state: draft.choice as 'no_blocker_reported' | 'approval_pending' | 'approved' }),
      };
  }
};

/** The line under a reading: context that is observed, not interpreted. */
const detailOf = (account: Account, key: SignalKey): string | null => {
  const reading = account.signals[key];
  if (reading.kind === 'unknown') {
    return key === 'adoption'
      ? `Not available: ${reading.reason}. This is not the same as 0% usage.`
      : `Not available: ${reading.reason}.`;
  }
  switch (key) {
    case 'adoption':
      return 'Weekly active licensed users.';
    case 'support':
      return account.signals.support.kind === 'known' ? (account.signals.support.value.summary ?? null) : null;
    case 'sponsor':
      return account.signals.sponsor.kind === 'known' ? (account.signals.sponsor.value.note ?? null) : null;
    default:
      return account.signals.budget.kind === 'known' &&
        account.signals.budget.value.state === 'no_blocker_reported'
        ? 'Nobody has reported a blocker. That is not a confirmed budget.'
        : null;
  }
};

function Trend({ account }: { account: Account }) {
  const { adoption } = account.signals;
  if (adoption.kind !== 'known' || adoption.value.previousPct === undefined) return null;
  const { currentPct, previousPct } = adoption.value;
  if (currentPct === previousPct) return <span className={styles.trend}>unchanged from {previousPct}%</span>;
  const Icon = currentPct < previousPct ? TrendingDown : TrendingUp;
  return (
    <span className={styles.trend}>
      <Icon aria-hidden />
      {currentPct < previousPct ? 'down' : 'up'} from {previousPct}%
    </span>
  );
}

function SignalEditor({
  account,
  signalKey,
  onDone,
}: {
  account: Account;
  signalKey: SignalKey;
  onDone: () => void;
}) {
  const { state, dispatch } = useWorkbench();
  const notify = useToast();
  const [draft, setDraft] = useState(() => toDraft(account, signalKey));
  const [error, setError] = useState<string>();
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setError(undefined);
  };
  const label = SIGNAL_LABELS[signalKey];
  const isUnknown = draft.choice === UNKNOWN;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const update = toUpdate(signalKey, draft);
    if (typeof update === 'string') return setError(update);
    const before = assessAttention(account, state.sampleDay).status;
    const result = dispatch({ type: 'updateSignal', accountId: account.id, update }, { afterSheet: true });
    if (!result.ok) return setError(result.errors.reading ?? 'This reading could not be saved.');
    const after = assessAttention(result.state.accounts.find((a) => a.id === account.id)!, state.sampleDay).status;
    notify(
      before === after
        ? `${label} updated. ${account.name} stays in ${STATUS_META[after].label}`
        : `${label} updated. ${account.name} moved from ${STATUS_META[before].label} to ${STATUS_META[after].label}`,
    );
    onDone();
  };

  return (
    <form className={styles.editor} onSubmit={submit} noValidate aria-label={`Update ${label.toLowerCase()}`}>
      <div className={styles.editorRow}>
        <SelectField
          label={`${label} reading`}
          value={draft.choice}
          onChange={(e) => set({ choice: e.target.value })}
          autoFocus
        >
          {CHOICES[signalKey].map(([value, text]) => (
            <option key={value} value={value}>
              {text}
            </option>
          ))}
        </SelectField>
        {signalKey === 'adoption' && !isUnknown && (
          <TextField
            label="Weekly active licensed users (%)"
            type="number"
            inputMode="numeric"
            min={0}
            max={100}
            value={draft.pct}
            onChange={(e) => set({ pct: e.target.value })}
            error={error}
          />
        )}
        {signalKey === 'support' && (draft.choice === 'open' || draft.choice === 'resolved') && (
          <SelectField
            label="Severity"
            value={draft.severity}
            onChange={(e) => set({ severity: e.target.value as Draft['severity'] })}
          >
            <option value="critical">Critical</option>
            <option value="standard">Standard</option>
          </SelectField>
        )}
      </div>
      {isUnknown && (
        <TextField
          label="Why is it not available?"
          value={draft.reason}
          onChange={(e) => set({ reason: e.target.value })}
          error={error}
          hint="Recorded as unknown. It will not be counted as zero or as a risk."
        />
      )}
      {!isUnknown &&
        ((signalKey === 'support' && draft.choice !== 'none') || signalKey === 'sponsor') && (
          <TextField
            label={signalKey === 'support' ? 'Issue summary' : 'Note from the last contact'}
            optional
            value={draft.text}
            onChange={(e) => set({ text: e.target.value })}
          />
        )}
      {error && signalKey !== 'adoption' && !isUnknown && <Callout tone="danger">{error}</Callout>}
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Save reading
        </Button>
      </div>
    </form>
  );
}

export function SignalsPanel({ account, attention }: { account: Account; attention: Attention }) {
  const { state, dispatch } = useWorkbench();
  const notify = useToast();
  const [editing, setEditing] = useState<SignalKey | null>(null);
  const moment = useMoment(account.id);

  const resolveIssue = () => {
    const { support } = account.signals;
    if (support.kind !== 'known') return;
    const result = dispatch({
      type: 'updateSignal',
      accountId: account.id,
      update: { signal: 'support', reading: known({ ...support.value, state: 'resolved' }) },
    });
    if (!result.ok) return;
    const after = assessAttention(result.state.accounts.find((a) => a.id === account.id)!, state.sampleDay).status;
    notify(
      after === attention.status
        ? `Issue resolved. ${account.name} stays in ${STATUS_META[after].label}`
        : `Issue resolved. ${account.name} moved from ${STATUS_META[attention.status].label} to ${STATUS_META[after].label}`,
    );
  };

  return (
    <Section id="signals" kind="observed" step="1 · Observed" title="Signals">
      <ul className={styles.signals}>
        {SIGNAL_KEYS.map((key) => {
          const Icon = SIGNAL_ICONS[key];
          const reading = account.signals[key];
          const concerns = attention.concerns.filter((c) => c.signal === key);
          const gap = attention.gaps.find((g) => g.signal === key);
          const detail = detailOf(account, key);
          const { support } = account.signals;
          const openIssue = key === 'support' && support.kind === 'known' && support.value.state === 'open';
          return (
            <li key={key} className={styles.signal}>
              <span
                className={cx(
                  styles.signalIcon,
                  concerns.length > 0 && styles.signalIconRisk,
                  reading.kind === 'unknown' && styles.signalIconUnknown,
                  moment?.kinds.includes('learned') && moment.signal === key && momentStyles.learned,
                )}
                aria-hidden
              >
                <Icon />
              </span>
              <div>
                <span className={styles.signalLabel}>{SIGNAL_LABELS[key]}</span>
                <p className={cx(styles.signalValue, reading.kind === 'unknown' && styles.signalUnknown)}>
                  {describeReading(key, reading)}
                  {key === 'adoption' && <Trend account={account} />}
                </p>
                {detail && <p className={styles.signalDetail}>{detail}</p>}
                {concerns.map((concern) => (
                  <p key={concern.ruleId} className={cx(styles.flag, styles.flagConcern)}>
                    <TriangleAlert aria-hidden />
                    Risk signal: {concern.statement}
                  </p>
                ))}
                {gap && (
                  <p className={cx(styles.flag, styles.flagGap)}>
                    <CircleHelp aria-hidden />
                    Missing reading, not a risk signal
                  </p>
                )}
                {openIssue && (
                  <Button className={styles.resolve} size="small" icon={<Check aria-hidden />} onClick={resolveIssue}>
                    Mark resolved
                  </Button>
                )}
              </div>
              <Button
                size="small"
                variant="ghost"
                icon={<Pencil aria-hidden />}
                onClick={() => setEditing(key)}
                aria-label={`Update ${SIGNAL_LABELS[key].toLowerCase()}`}
              />
            </li>
          );
        })}
      </ul>

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing ? `Update ${SIGNAL_LABELS[editing].toLowerCase()}` : ''}
        description={`A new reading for ${account.name}. The status is recalculated from it.`}
      >
        {editing && <SignalEditor account={account} signalKey={editing} onDone={() => setEditing(null)} />}
      </Sheet>
    </Section>
  );
}
