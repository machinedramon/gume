import { ATTENTION_RULES, CONCERN_RULES } from '@rw/domain';
import { Link } from 'react-router';
import { Download, Play, RotateCcw } from 'lucide-react';
import { Button, Token } from '../../ui/atoms';
import { Sheet, StatusBadge } from '../../ui/molecules';
import styles from './guide.module.css';

/**
 * How Gume works, one tap away from anywhere. The rule lists are rendered
 * from the same objects the domain evaluates, so this text cannot drift from
 * what the app actually does.
 */
export function GuideSheet({
  open,
  onClose,
  onReplayIntro,
  onReset,
  onInstall,
}: {
  open: boolean;
  onClose: () => void;
  onReplayIntro: () => void;
  onReset: () => void;
  /** Present only when the browser offers to install the app. */
  onInstall?: () => void;
}) {
  return (
    <Sheet
      wide
      open={open}
      onClose={onClose}
      title="Where do your two interventions go?"
      description="Forty accounts, two interventions a week. Gume keeps three questions apart, because one score cannot answer all of them."
    >
      <div className={styles.guide}>
        <div className={styles.axes}>
          <div className={styles.axis}>
            <p className={styles.axisTitle}>What is it worth?</p>
            <p className={styles.axisText}>Contract value. It never makes an account look at risk.</p>
          </div>
          <div className={styles.axis}>
            <p className={styles.axisTitle}>What do we know?</p>
            <p className={styles.axisText}>What was observed, and what is missing. Missing is not bad.</p>
          </div>
          <div className={styles.axis}>
            <p className={styles.axisTitle}>What can be done?</p>
            <p className={styles.axisText}>An intervention that fits, with an owner and a date before renewal.</p>
          </div>
        </div>

        <div className={styles.sections}>
          <section>
            <h3 className={styles.heading}>How to read the marks</h3>
            <ul className={styles.legend}>
              <li className={styles.legendRow}>
                <span className={styles.swatch}>
                  <span className={styles.swatchSolid} />
                </span>
                <span>
                  <strong>Solid: observed.</strong> A reading that exists.
                </span>
              </li>
              <li className={styles.legendRow}>
                <span className={styles.swatch}>
                  <span className={styles.swatchHatch} />
                </span>
                <span>
                  <strong>Hatched: unknown or unverified.</strong> A missing reading, a hypothesis, an AI draft.
                </span>
              </li>
              <li className={styles.legendRow}>
                <span className={styles.swatch}>
                  <span className={styles.swatchFilled} />
                </span>
                <span>
                  <strong>Filled: agreed.</strong> A saved plan, a follow-up date.
                </span>
              </li>
              <li className={styles.legendRow}>
                <span className={styles.swatch}>
                  <span className={styles.swatchAccent} />
                </span>
                <span>
                  <strong>Vermilion: needs your decision.</strong> A risk signal, or an account to act on. Value
                  is never coloured.
                </span>
              </li>
              <li className={styles.legendRow}>
                <span className={styles.swatch}>
                  <Token state="solid" size="1.125rem" />
                </span>
                <span>
                  <strong>Token: one of your two interventions.</strong> It leaves the tray when you commit it.
                </span>
              </li>
            </ul>
          </section>

          <section>
            <h3 className={styles.heading}>How the status is decided</h3>
            <p className={styles.note}>Fixed rules. Not a score, not a prediction.</p>
            <ul className={styles.list}>
              {ATTENTION_RULES.map((rule) => (
                <li key={rule.status} className={styles.item}>
                  <StatusBadge status={rule.status} />
                  <span className={styles.itemText}>{rule.description}</span>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className={styles.heading}>How the two interventions are suggested</h3>
            <ol className={styles.steps}>
              <li>Only accounts in “Act now” are candidates. Evidence and timing decide this, not contract size.</li>
              <li>
                Among those, larger contract value comes first, then the sooner renewal. As many as you have free
                interventions are suggested.
              </li>
              <li>“Needs information” accounts get an information request. It does not use an intervention.</li>
            </ol>
            <p className={styles.note}>
              Known weakness: a small account with strong evidence is ranked last. Gume says so on that account,
              so you can overrule it.
            </p>
          </section>

          <section>
            <h3 className={styles.heading}>What counts as a risk signal</h3>
            <p className={styles.note}>
              Each rule fires only on a reading that exists. The thresholds are assumptions of this prototype.
            </p>
            <ul className={styles.bullets}>
              {CONCERN_RULES.map((rule) => (
                <li key={rule.id}>{rule.description}</li>
              ))}
            </ul>
          </section>

          <section className={styles.full}>
            <h3 className={styles.heading}>Try it: Cove and Drift</h3>
            <ol className={styles.steps}>
              <li>
                <span>
                  Open{' '}
                  <Link to="/accounts/cove" onClick={onClose}>
                    Cove
                  </Link>
                  . Usage is healthy and the sponsor is positive, but a critical issue is open. The conflict stays
                  visible.
                </span>
              </li>
              <li>
                <span>
                  Open{' '}
                  <Link to="/accounts/drift" onClick={onClose}>
                    Drift
                  </Link>
                  . Adoption and sentiment are unknown, so it is not called at risk, and not called healthy.
                </span>
              </li>
              <li>
                <span>
                  On Cove, plan an intervention with an owner and a follow-up date. On Drift, record what you need
                  to find out.
                </span>
              </li>
              <li>
                <span>Reload the page. Both plans are still there, next to their evidence.</span>
              </li>
              <li>
                <span>On Cove, mark the issue resolved. The status changes and the plan is flagged for review.</span>
              </li>
            </ol>
            <p className={styles.note}>
              The header also shows how many accounts needing attention have a plan. That number measures whether
              a plan exists, not whether the account renews.
            </p>
            {/* On a phone the header has no room for these, so they live here. */}
            <div className={styles.actions}>
              <Button size="small" icon={<Play aria-hidden />} onClick={onReplayIntro}>
                Replay the intro
              </Button>
              {onInstall && (
                <Button size="small" icon={<Download aria-hidden />} onClick={onInstall}>
                  Install Gume
                </Button>
              )}
              <Button size="small" icon={<RotateCcw aria-hidden />} onClick={onReset}>
                Reset sample data
              </Button>
            </div>
          </section>
        </div>
      </div>
    </Sheet>
  );
}
