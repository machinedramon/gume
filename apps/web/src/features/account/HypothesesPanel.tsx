import { SIGNAL_KEYS, SIGNAL_LABELS, type Account, type SignalKey } from '@rw/domain';
import { Plus, Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAssistant } from '../../app/assistant';
import { useWorkbench } from '../../app/store';
import { cx } from '../../lib/format';
import type { HypothesisDraft } from '../../infra/assistant';
import { Badge, Button, Skeleton, TextAreaField, TextField } from '../../ui/atoms';
import { Callout, Section, Sheet, useToast } from '../../ui/molecules';
import styles from './account.module.css';

type AiState =
  | { phase: 'closed' }
  | { phase: 'loading' }
  | { phase: 'ready'; drafts: HypothesisDraft[] }
  | { phase: 'error'; message: string };

const basedOnText = (keys: SignalKey[]): string =>
  keys.length ? `Based on ${keys.map((k) => SIGNAL_LABELS[k].toLowerCase()).join(', ')}` : 'Not tied to a signal';

function AddHypothesisForm({ account, onDone }: { account: Account; onDone: () => void }) {
  const { dispatch } = useWorkbench();
  const notify = useToast();
  const [text, setText] = useState('');
  const [check, setCheck] = useState('');
  const [basedOn, setBasedOn] = useState<SignalKey[]>([]);
  const [error, setError] = useState<string>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = dispatch(
      {
        type: 'addHypothesis',
        accountId: account.id,
        hypothesis: { text, source: 'manager', basedOn, ...(check.trim() ? { check: check.trim() } : {}) },
      },
      { afterSheet: true },
    );
    if (!result.ok) return setError(result.errors.text);
    notify('Hypothesis added');
    onDone();
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate aria-label="Add a hypothesis">
      <TextAreaField
        label="Hypothesis"
        hint="Write it as a possibility, for example: The champion may have left the company."
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(undefined);
        }}
        error={error}
        autoFocus
      />
      <TextField
        label="What would confirm or rule it out?"
        optional
        value={check}
        onChange={(e) => setCheck(e.target.value)}
      />
      <fieldset className={styles.checks}>
        <legend>Which signals is it based on?</legend>
        {SIGNAL_KEYS.map((key) => (
          <label key={key} className={styles.check}>
            <input
              type="checkbox"
              checked={basedOn.includes(key)}
              onChange={(e) =>
                setBasedOn((current) => (e.target.checked ? [...current, key] : current.filter((k) => k !== key)))
              }
            />
            {SIGNAL_LABELS[key]}
          </label>
        ))}
      </fieldset>
      <div className={styles.formActions}>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary">
          Add hypothesis
        </Button>
      </div>
    </form>
  );
}

export function HypothesesPanel({ account }: { account: Account }) {
  const { state, dispatch } = useWorkbench();
  const assistant = useAssistant();
  const notify = useToast();
  const hypotheses = state.hypotheses[account.id] ?? [];

  const [adding, setAdding] = useState(false);
  const [ai, setAi] = useState<AiState>({ phase: 'closed' });
  const request = useRef<AbortController | null>(null);

  // Drafts belong to the account they were written for: drop them, and any
  // request still in flight, when the manager moves to another account.
  useEffect(() => {
    setAi({ phase: 'closed' });
    setAdding(false);
    return () => request.current?.abort();
  }, [account.id]);

  const closeAi = () => {
    request.current?.abort();
    setAi({ phase: 'closed' });
  };

  const draftWithAi = async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setAi({ phase: 'loading' });
    try {
      const drafts = await assistant.draft(account, state.sampleDay, controller.signal);
      if (!controller.signal.aborted) setAi({ phase: 'ready', drafts });
    } catch (cause) {
      if (controller.signal.aborted) return;
      setAi({
        phase: 'error',
        message: cause instanceof Error ? cause.message : 'The assistant is not available right now.',
      });
    }
  };

  const dismiss = (draft: HypothesisDraft) =>
    setAi((current) => {
      if (current.phase !== 'ready') return current;
      const drafts = current.drafts.filter((d) => d !== draft);
      return drafts.length ? { phase: 'ready', drafts } : { phase: 'closed' };
    });

  const keep = (draft: HypothesisDraft) => {
    dispatch({
      type: 'addHypothesis',
      accountId: account.id,
      hypothesis: { text: draft.text, source: 'ai', basedOn: draft.basedOn, check: draft.check },
    });
    dismiss(draft);
    notify('AI draft kept as a hypothesis');
  };

  return (
    <Section id="hypotheses" kind="interpreted" step="2 · Interpreted" title="Hypotheses">
      <div className={styles.stack}>
        {hypotheses.length === 0 && (
          <p className={styles.muted}>
            Possible explanations, not facts. A hypothesis never changes the status; only a signal does. None
            recorded yet.
          </p>
        )}

        {hypotheses.map((h) => (
          <div key={h.id} className={styles.hypothesis}>
            <div className={styles.hypothesisTop}>
              <p className={styles.hypothesisText}>{h.text}</p>
              <Button
                size="small"
                variant="ghost"
                icon={<X aria-hidden />}
                aria-label={`Discard hypothesis: ${h.text}`}
                onClick={() => dispatch({ type: 'removeHypothesis', accountId: account.id, hypothesisId: h.id })}
              />
            </div>
            {h.check && (
              <p className={styles.checkLine}>
                <strong>To check:</strong> {h.check}
              </p>
            )}
            <div className={styles.hypothesisMeta}>
              <Badge tone="info">Unverified</Badge>
              {h.source === 'ai' && (
                <Badge tone="neutral" icon={<Sparkles aria-hidden />}>
                  AI draft, kept by manager
                </Badge>
              )}
              <span>{basedOnText(h.basedOn)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className={styles.panelFoot}>
        <Button size="small" icon={<Plus aria-hidden />} onClick={() => setAdding(true)}>
          Add a hypothesis
        </Button>
        <Button size="small" icon={<Sparkles aria-hidden />} onClick={draftWithAi}>
          Draft with AI
        </Button>
      </div>

      <Sheet
        open={adding}
        onClose={() => setAdding(false)}
        title="Add a hypothesis"
        description={`Your reading of what is going on at ${account.name}. It is recorded as unverified.`}
      >
        <AddHypothesisForm account={account} onDone={() => setAdding(false)} />
      </Sheet>

      <Sheet
        open={ai.phase !== 'closed'}
        onClose={closeAi}
        title="AI drafts"
        description="Written by a language model from the signals on this account only. They can be wrong. Nothing is saved unless you keep it."
      >
        <div className={styles.stack}>
          {/* The only skeleton in the app: this is the only content fetched over the network. */}
          {ai.phase === 'loading' && (
            <div className={styles.stack} role="status" aria-label="The assistant is drafting hypotheses">
              <p className={styles.thinking}>
                <span className={styles.thinkingRing} aria-hidden />
                Reading the signals…
              </p>
              {[0, 1].map((i) => (
                <div key={i} className={styles.skeletonCard}>
                  <Skeleton width="92%" />
                  <Skeleton width="68%" />
                  <Skeleton width="40%" height="0.75rem" />
                </div>
              ))}
            </div>
          )}

          {ai.phase === 'ready' && ai.drafts.length === 0 && (
            <Callout tone="info" title="Nothing to propose">
              The assistant found no hypothesis that the signals on this account support. Missing readings are
              not evidence.
            </Callout>
          )}

          {ai.phase === 'ready' &&
            ai.drafts.map((draft) => (
              <div key={draft.text} className={cx(styles.hypothesis, styles.aiDraft)}>
                <p className={styles.hypothesisText}>{draft.text}</p>
                <p className={styles.checkLine}>
                  <strong>To check:</strong> {draft.check}
                </p>
                <div className={styles.hypothesisMeta}>
                  <span>{basedOnText(draft.basedOn)}</span>
                </div>
                <div className={styles.actions}>
                  <Button size="small" variant="primary" onClick={() => keep(draft)}>
                    Keep as hypothesis
                  </Button>
                  <Button size="small" variant="ghost" onClick={() => dismiss(draft)}>
                    Dismiss
                  </Button>
                </div>
              </div>
            ))}

          {ai.phase === 'error' && (
            <Callout tone="warn" title="AI drafts are unavailable" live>
              {ai.message} You can still write a hypothesis yourself.
            </Callout>
          )}
        </div>
      </Sheet>
    </Section>
  );
}
