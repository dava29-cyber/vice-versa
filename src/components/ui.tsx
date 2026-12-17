// The design system's building blocks (docs/design/system.md). Screens are made of these: a header,
// grouped rows for lists and settings, 44 px icon buttons, one empty state, and game cash with its coin.
import type { HTMLAttributes, ReactNode } from 'react';
import { Icon } from './Icon';
import { formatCash } from '../game/progression';

/** A tab's header: the Anton title on the left, the actions (chat, bell, one more) on the right. */
export function ScreenHeader({ title, eyebrow, actions, className = '' }: { title: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={`screen-head ${className}`}>
      <div className="grow">
        {eyebrow && <div className="screen-eyebrow hud">{eyebrow}</div>}
        <h1 className="display screen-title">{title}</h1>
      </div>
      {actions && <div className="head-actions">{actions}</div>}
    </header>
  );
}

/** A full screen pushed over the tabs (Chat, Settings): back on the left, the title in the middle. */
export function PushHeader({ title, onBack, backLabel, actions }: { title: ReactNode; onBack: () => void; backLabel: string; actions?: ReactNode }) {
  return (
    <header className="push-head">
      <IconButton icon="back" label={backLabel} onClick={onBack} className="push-back" plain />
      <div className="push-title">{title}</div>
      <div className="push-actions">{actions}</div>
    </header>
  );
}

/** Rows that belong together, in one rounded surface (an iOS inset group), with an optional label and note. */
export function Group({ label, children, footer, className = '', ...rest }: { label?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string } & HTMLAttributes<HTMLElement>) {
  return (
    <section className={`group-wrap ${className}`} {...rest}>
      {label && <div className="group-label hud">{label}</div>}
      <div className="group">{children}</div>
      {footer && <div className="group-foot">{footer}</div>}
    </section>
  );
}

export interface RowProps {
  icon?: string;
  /** the icon tile's colour (a CSS colour); default the accent */
  tint?: string;
  /** something drawn instead of the icon tile (an avatar, a picture) */
  lead?: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  /** a short value on the right (a count, a setting's current choice) */
  value?: ReactNode;
  /** a control on the right (a switch, a button); a row with a control is not itself a button */
  control?: ReactNode;
  onClick?: () => void;
  chevron?: boolean;
  tone?: 'bad';
  className?: string;
  [data: `data-${string}`]: string | undefined;
}

/** One line of a group: icon, title and detail, then a value, a control or a chevron. */
export function Row({ icon, tint, lead, title, detail, value, control, onClick, chevron, tone, className = '', ...data }: RowProps) {
  const body = (
    <>
      {lead ?? (icon && <span className="row-ico" style={tint ? { ['--c' as string]: tint } : undefined}><Icon name={icon} size={18} /></span>)}
      <span className="row-main">
        <span className="row-title">{title}</span>
        {detail && <span className="row-detail">{detail}</span>}
      </span>
      {value != null && <span className="row-value">{value}</span>}
      {control}
      {chevron && <Icon name="chevron" size={18} className="row-chev" />}
    </>
  );
  const cls = `row-item ${tone ? 'tone-' + tone : ''} ${className}`;
  return onClick && !control
    ? <button type="button" className={cls} onClick={onClick} {...data}>{body}</button>
    : <div className={cls} onClick={onClick} {...data}>{body}</div>;
}

/** A round icon button with a 44 px hit area, a label for screen readers and an optional count. */
export function IconButton({ icon, label, onClick, badge, className = '', plain, size = 20 }: { icon: string; label: string; onClick?: () => void; badge?: number; className?: string; plain?: boolean; size?: number }) {
  return (
    <button type="button" className={`icon-btn ${plain ? 'plain' : ''} ${className}`} aria-label={label} onClick={onClick}>
      <Icon name={icon} size={size} />
      {!!badge && <span className="bell-badge hud">{badge > 99 ? '99+' : badge}</span>}
    </button>
  );
}

/** Nothing here yet: a picture, one line that says what to do, one action. */
export function EmptyState({ art, icon = 'sparkles', text, action, className = '' }: { art?: ReactNode; icon?: string; text: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`empty-state ${className}`}>
      {art ?? <span className="empty-ico"><Icon name={icon} size={28} /></span>}
      <p>{text}</p>
      {action}
    </div>
  );
}

/** Game cash: gold, with its coin. Real money never uses this. */
export function GameCash({ n, sign, className = '' }: { n: number; sign?: '+'; className?: string }) {
  return <span className={`game-cash ${className}`}>{sign}{formatCash(n)}</span>;
}
