import type { Account, SignalKey } from '@rw/domain';

/** A reading in one or two words, for the evidence strip. */
export const shortReading = (account: Account, key: SignalKey): string => {
  const { adoption, support, sponsor, budget } = account.signals;
  switch (key) {
    case 'adoption':
      return adoption.kind === 'unknown' ? 'Unknown' : `${adoption.value.currentPct}%`;
    case 'support':
      if (support.kind === 'unknown') return 'Unknown';
      if (support.value.state === 'none') return 'None';
      if (support.value.state === 'resolved') return 'Resolved';
      return support.value.severity === 'critical' ? 'Critical' : 'Open';
    case 'sponsor':
      if (sponsor.kind === 'unknown') return 'Unknown';
      return { positive: 'Positive', neutral: 'Neutral', negative: 'Negative', unreachable: 'Silent' }[
        sponsor.value.stance
      ];
    default:
      if (budget.kind === 'unknown') return 'Unknown';
      return { no_blocker_reported: 'No flag', approval_pending: 'Pending', approved: 'Approved' }[
        budget.value.state
      ];
  }
};
