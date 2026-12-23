import { cx } from './cx';

const base =
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none';

const variants = {
  primary: 'bg-video text-bg hover:bg-[#98c1ec]',
  secondary: 'border border-line-strong/60 bg-raised hover:border-line-strong hover:bg-line',
  ghost: 'text-muted hover:bg-raised hover:text-ink',
  danger: 'bg-danger text-bg hover:bg-[#f4b0a8]',
};

const sizes = {
  md: 'h-9 px-3.5 pointer-coarse:h-11',
  icon: 'size-8 shrink-0 pointer-coarse:size-11',
};

export const buttonClass = (
  variant: keyof typeof variants = 'secondary',
  size: keyof typeof sizes = 'md',
  extra?: string,
): string => cx(base, variants[variant], sizes[size], extra);
