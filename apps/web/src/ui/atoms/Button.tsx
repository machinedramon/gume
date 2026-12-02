import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../../lib/format';
import styles from './atoms.module.css';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'small' | 'medium';
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'medium',
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        styles.button,
        styles[variant],
        size === 'small' && styles.small,
        // No visible label: draw it as a circle.
        Boolean(icon) && !children && styles.iconOnly,
        className,
      )}
      // A button with no visible text still says what it does, on hover.
      title={rest.title ?? (icon && !children ? rest['aria-label'] : undefined)}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
}
