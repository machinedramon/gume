import type { AttentionStatus, PlanStatus } from '@rw/domain';
import type { Tone } from '../ui/atoms';

export const STATUS_ORDER: readonly AttentionStatus[] = ['act_now', 'needs_info', 'watch', 'on_track'];

/** Shorter names for the filter chips, where space is tight. */
export const STATUS_SHORT: Record<AttentionStatus, string> = {
  act_now: 'Act now',
  needs_info: 'Needs info',
  watch: 'Watch',
  on_track: 'On track',
};

export const STATUS_META: Record<AttentionStatus, { label: string; tone: Tone; blurb: string }> = {
  act_now: {
    label: 'Act now',
    tone: 'act',
    blurb: 'A risk signal is observed and the renewal is inside the action window.',
  },
  needs_info: {
    label: 'Needs information',
    tone: 'info',
    blurb: 'A reading is missing. Find out before choosing an intervention.',
  },
  watch: {
    label: 'Watch',
    tone: 'watch',
    blurb: 'A risk signal is observed, but there is still time before renewal.',
  },
  on_track: {
    label: 'On track',
    tone: 'track',
    blurb: 'All readings are available and none matches a risk rule.',
  },
};

export const PLAN_STATUS_LABEL: Record<PlanStatus, string> = {
  open: 'Open',
  done: 'Followed through',
  blocked: 'Blocked',
};
