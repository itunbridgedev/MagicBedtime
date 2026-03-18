import AdminButton from './AdminButton';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  loading?: boolean;
}

export default function ConfirmDialog({
  title, message, confirmLabel = 'Delete', onConfirm, onCancel, loading,
}: ConfirmDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-lg shadow-xl p-6 max-w-sm w-full mx-4">
        <h3 className="text-base font-semibold text-gray-900 mb-2">{title}</h3>
        <p className="text-sm text-gray-500 mb-6">{message}</p>
        <div className="flex justify-end gap-3">
          <AdminButton variant="secondary" onClick={onCancel} disabled={loading}>Cancel</AdminButton>
          <AdminButton variant="danger" onClick={onConfirm} loading={loading}>{confirmLabel}</AdminButton>
        </div>
      </div>
    </div>
  );
}
