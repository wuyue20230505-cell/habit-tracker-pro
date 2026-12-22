import { HabitIcon } from './AppIcon';

interface Props {
  icon: string;
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}

export default function EmptyState({ icon, title, description, action }: Props) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div
        className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          color: 'var(--muted)',
        }}
      >
        <HabitIcon emoji={icon} size={28} />
      </div>
      <h3 className="text-base font-semibold text-[var(--text)] mb-1.5">{title}</h3>
      <p className="text-[var(--muted)] text-xs mb-6 max-w-xs leading-relaxed">{description}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="ht-btn-primary !px-5 !py-2.5"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
