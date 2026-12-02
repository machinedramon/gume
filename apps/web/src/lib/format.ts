import type { IsoDate } from '@rw/domain';

const usdFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

const shortDateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const timeFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

export const usd = (value: number): string => usdFormat.format(value);

export const formatDate = (date: IsoDate): string => dateFormat.format(new Date(`${date}T00:00:00Z`));

export const formatShortDate = (date: IsoDate): string =>
  shortDateFormat.format(new Date(`${date}T00:00:00Z`));

export const formatTimestamp = (iso: string): string => timeFormat.format(new Date(iso));

export const renewsIn = (days: number): string => {
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} overdue`;
  if (days === 0) return 'today';
  return `in ${days} day${days === 1 ? '' : 's'}`;
};

export const cx = (...parts: Array<string | false | null | undefined>): string =>
  parts.filter(Boolean).join(' ');
