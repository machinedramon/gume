import {
  capacityPhrase,
  committedInterventions,
  daysBetween,
  draftFromPlan,
  emptyDraft,
  fittingInterventions,
  INTERVENTIONS,
  interventionOption,
  isEvidenceBacked,
  isPlanStale,
  slotsRemaining,
  suggestAllocation,
  THRESHOLDS,
  validatePlan,
  type Account,
  type Attention,
  type Plan,
  type PlanDraft,
} from '@rw/domain';
import { Check, CircleDashed, Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useMoment, useWorkbench } from '../../app/store';
import { cx, formatDate } from '../../lib/format';
import { describeRule } from '../../lib/rules';
import { PLAN_STATUS_LABEL } from '../../lib/status';
import { Badge, Burst, Button, TextAreaField, TextField, Token } from '../../ui/atoms';
import { Callout, Section, Sheet, useToast } from '../../ui/molecules';
import styles from './account.module.css';

function PlanForm({
  account,
  attention,
  existing,
  onSaved,
  onCancel,
}: {
  account: Account;
  attention: Attention;
  existing?: Plan;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const { state, dispatch } = useWorkbench();
  const notify = useToast();
  const [draft, setDraft] = useState<PlanDraft>(() => {
    if (existing) return draftFromPlan(existing);
    // An account with nothing but missing readings starts on the information path.
    return { ...emptyDraft(account), kind: attention.status === 'needs_info' ? 'needs_info' : 'intervention' };
  });
  const [submitted, setSubmitted] = useState(false);
  const set = (patch: Partial<PlanDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const validation = validatePlan(draft, account, state);
  // Errors appear once the manager has tried to save, then update as they type.
  const errors = submitted ? validation.errors : {};
  const fitting = fittingInterventions(attention);
  const used = committedInterventions(state).length;
  const holdsSlot = existing?.kind === 'intervention';
  const noSlotLeft = !holdsSlot && used >= state.weeklyCapacity;

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setSubmitted(true);
    const result = dispatch({ type: 'savePlan', accountId: account.id, draft }, { afterSheet: true });
    if (!result.ok) {
      // Once the errors are on screen, send focus to the first field to fix.
      requestAnimationFrame(() =>
        form.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"] input')?.focus(),
      );
      return;
    }
    notify(`Plan saved for ${account.name}`);
    onSaved();
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate aria-label="Plan">
      <fieldset className={styles.segmented}>
        <legend className="sr-only">What do you want to record?</legend>
        {(
          [
            ['intervention', 'Commit an intervention'],
            ['needs_info', 'More information needed'],
          ] as const
        ).map(([kind, label]) => (
          <label key={kind} className={styles.segment}>
            <input type="radio" name="kind" checked={draft.kind === kind} onChange={() => set({ kind })} />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>

      {draft.kind === 'intervention' ? (
        <>
          {noSlotLeft ? (
            <Callout tone="warn" title="No intervention left this week">
              {validation.errors.intervention}
            </Callout>
          ) : (
            <p className={styles.muted}>
              {holdsSlot
                ? 'This plan already holds one of your interventions for this week.'
                : `Uses one of your ${state.weeklyCapacity} interventions this week. ${
                    state.weeklyCapacity - used
                  } left.`}
            </p>
          )}
          <fieldset
            className={styles.options}
            data-invalid={Boolean(errors.intervention)}
            aria-describedby={errors.intervention ? 'intervention-error' : undefined}
          >
            <legend>Intervention</legend>
            {INTERVENTIONS.map((option) => (
              <label key={option.type} className={styles.option}>
                <input
                  type="radio"
                  name="intervention"
                  checked={draft.intervention === option.type}
                  onChange={() => set({ intervention: option.type })}
                />
                <span className={styles.optionLabel}>
                  {option.label}
                  {fitting.includes(option.type) && <Badge tone="track">Fits a signal on this account</Badge>}
                </span>
                <span className={styles.optionText}>{option.description}</span>
              </label>
            ))}
          </fieldset>
          {errors.intervention && !noSlotLeft && (
            <Callout tone="danger" live>
              <span id="intervention-error">{errors.intervention}</span>
            </Callout>
          )}
        </>
      ) : (
        <TextAreaField
          label="What needs to be found out?"
          hint="Recording this does not use one of your interventions."
          value={draft.question}
          onChange={(e) => set({ question: e.target.value })}
          error={errors.question}
        />
      )}

      {validation.warnings.map((warning) => (
        <Callout key={warning} tone="warn" title="Check the fit" live>
          {warning} You can still save it.
        </Callout>
      ))}

      <div className={styles.pair}>
        <TextField
          label="Owner"
          hint="Who follows through."
          value={draft.owner}
          onChange={(e) => set({ owner: e.target.value })}
          error={errors.owner}
        />
        <TextField
          label="Next follow-up date"
          type="date"
          min={state.sampleDay}
          max={account.renewalDate}
          hint={`Up to the renewal on ${formatDate(account.renewalDate)}.`}
          value={draft.followUpDate}
          onChange={(e) => set({ followUpDate: e.target.value })}
          error={errors.followUpDate}
        />
      </div>

      <TextAreaField
        label="Note for the owner"
        optional
        value={draft.note}
        onChange={(e) => set({ note: e.target.value })}
      />

      <div className={styles.formActions}>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary">
          {existing ? 'Save changes' : 'Save plan'}
        </Button>
      </div>
    </form>
  );
}

function PlanSummary({
  account,
  attention,
  plan,
  justSaved,
  onEdit,
}: {
  account: Account;
  attention: Attention;
  plan: Plan;
  justSaved: boolean;
  onEdit: () => void;
}) {
  const { state, dispatch } = useWorkbench();
  const moment = useMoment(account.id);
  const notify = useToast();
  const stale = isPlanStale(plan, attention);
  const backed = isEvidenceBacked(plan, attention);
  const current = new Map(
    [...attention.concerns, ...attention.gaps].map((item) => [item.ruleId, item.statement] as const),
  );
  const daysBefore = daysBetween(plan.followUpDate, account.renewalDate);

  const remove = () => {
    dispatch({ type: 'removePlan', accountId: account.id });
    notify(
      plan.kind === 'intervention' ? 'Plan removed. One intervention is free again' : 'Information request removed',
    );
  };

  return (
    <div className={styles.planCard}>
      {justSaved && (
        <Callout tone="success" title="Plan saved" live>
          It is stored in this browser and will still be here after a reload.
        </Callout>
      )}
      {stale && (
        <Callout tone="warn" title="This plan may no longer be needed">
          None of the evidence it was based on is observed any more. Review it or remove it.
        </Callout>
      )}
      {!stale && !backed && plan.status !== 'done' && (
        <Callout tone="warn" title="Not backed by a current signal">
          {plan.kind === 'intervention'
            ? 'This intervention does not match a risk signal observed on this account.'
            : 'No reading is missing on this account any more.'}
        </Callout>
      )}

      <div>
        <span className={styles.planKind}>
          {plan.kind === 'intervention' ? (
            <>
              <span className={styles.spot}>
                <Token state="solid" size="0.875rem" />
                {moment?.kinds.includes('decision') && <Burst kind="decision" delayed />}
              </span>
              Intervention {plan.slot + 1} of {state.weeklyCapacity} · uses one of this week’s
            </>
          ) : (
            <>More information needed · no slot used</>
          )}
        </span>
        <p className={styles.planWhat}>
          {plan.kind === 'intervention' ? interventionOption(plan.intervention).label : plan.question}
        </p>
      </div>

      <dl className={styles.planFacts}>
        <div>
          <dt>Owner</dt>
          <dd>{plan.owner}</dd>
        </div>
        <div>
          <dt>Next follow-up</dt>
          <dd>
            {formatDate(plan.followUpDate)}
            <span className={styles.factNote}>
              {daysBefore === 0 ? 'on the renewal date' : `${daysBefore} day${daysBefore === 1 ? '' : 's'} before renewal`}
            </span>
          </dd>
        </div>
        <div>
          <dt>Follow-through</dt>
          <dd>
            <Badge tone={plan.status === 'done' ? 'track' : plan.status === 'blocked' ? 'act' : 'neutral'}>
              {PLAN_STATUS_LABEL[plan.status]}
            </Badge>
          </dd>
        </div>
        {plan.ownerNote && (
          <div>
            <dt>Owner’s note</dt>
            <dd>{plan.ownerNote}</dd>
          </div>
        )}
        {plan.note && (
          <div className={styles.wide}>
            <dt>Note for the owner</dt>
            <dd>{plan.note}</dd>
          </div>
        )}
      </dl>

      <div className={styles.basis}>
        <p className={styles.basisTitle}>Evidence this plan was based on</p>
        {plan.basedOn.length === 0 ? (
          <p className={styles.muted}>No risk signal or missing reading was observed when this plan was saved.</p>
        ) : (
          <ul className={styles.basisList}>
            {plan.basedOn.map((ruleId) => {
              const statement = current.get(ruleId);
              return (
                <li key={ruleId} className={cx(styles.basisItem, !statement && styles.basisGone)}>
                  {statement ? <Check aria-hidden /> : <CircleDashed aria-hidden />}
                  <span>
                    {statement ?? describeRule(ruleId)}
                    {statement ? ' · still observed' : ' · no longer observed'}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className={styles.actions}>
        <Button size="small" icon={<Pencil aria-hidden />} onClick={onEdit}>
          Edit plan
        </Button>
        <Button size="small" variant="danger" icon={<Trash2 aria-hidden />} onClick={remove}>
          Remove plan
        </Button>
      </div>
    </div>
  );
}

export function PlanPanel({ account, attention }: { account: Account; attention: Attention }) {
  const { state } = useWorkbench();
  const plan = state.plans[account.id];
  const [editing, setEditing] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const left = slotsRemaining(state);
  const candidate = suggestAllocation(state).find((c) => c.account.id === account.id);

  const headline =
    attention.status === 'needs_info'
      ? 'Find out before you spend an intervention'
      : attention.status === 'act_now'
        ? candidate?.suggested
          ? 'Suggested for one of your interventions'
          : 'A candidate for an intervention'
        : 'Nothing agreed yet';

  return (
    <Section id="plan" kind="agreed" step="3 · Agreed" title="Plan">
      {plan ? (
        <PlanSummary
          account={account}
          attention={attention}
          plan={plan}
          justSaved={justSaved}
          onEdit={() => {
            setJustSaved(false);
            setEditing(true);
          }}
        />
      ) : (
        <div className={styles.planEmpty}>
          <span className={styles.planEmptyTokens} aria-hidden>
            {Array.from({ length: state.weeklyCapacity }, (_, i) => (
              <Token key={i} state={i < left ? 'solid' : 'socket'} size="1.5rem" />
            ))}
          </span>
          <p className={styles.planEmptyTitle}>{headline}</p>
          <p className={styles.muted}>
            {left === 0
              ? `${state.weeklyCapacity === 0 ? 'No interventions are set for this week' : `${capacityPhrase(state.weeklyCapacity)} for this week ${state.weeklyCapacity === 1 ? 'is' : 'are'} committed`}. You can still record what you need to find out.`
              : `${left} of your ${state.weeklyCapacity} intervention${state.weeklyCapacity === 1 ? '' : 's'} ${
                  left === 1 ? 'is' : 'are'
                } free this week. An information request does not use one.`}
          </p>
          <Button variant="primary" onClick={() => setEditing(true)}>
            Plan this account
          </Button>
        </div>
      )}

      <Sheet
        open={editing}
        onClose={() => setEditing(false)}
        title={plan ? `Edit the plan for ${account.name}` : `Plan for ${account.name}`}
        description="Commit one of this week’s interventions, or record what you need to find out first."
      >
        <PlanForm
          account={account}
          attention={attention}
          existing={plan}
          onSaved={() => {
            setEditing(false);
            setJustSaved(true);
          }}
          onCancel={() => setEditing(false)}
        />
      </Sheet>
    </Section>
  );
}
