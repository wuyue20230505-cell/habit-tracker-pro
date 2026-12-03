import { useI18n } from '../i18n';

interface Props {
  open: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function ConfirmDialog({ open, title, message, onConfirm, onCancel }: Props) {
  const { t } = useI18n();
  if (!open) return null;

  return (
    <div className="ht-overlay !z-[85] !items-center p-4" onClick={onCancel}>
      <div
        className="ht-sheet !max-w-xs !rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-bold text-[var(--text)] mb-2">{title}</h3>
        <p className="text-sm text-[var(--text-2)] mb-5 leading-relaxed">{message}</p>
        <div className="flex gap-3 justify-end">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl bg-[var(--surface)] text-[var(--text-2)] hover:bg-[var(--surface-2)] transition-colors text-sm"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl bg-red-500 text-white hover:bg-red-600 transition-colors text-sm"
          >
            {t('common.confirm')}
          </button>
        </div>
      </div>
    </div>
  );
}
