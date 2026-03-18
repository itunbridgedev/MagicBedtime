import { useRef, useState } from 'react';
import { uploadImage } from '@/api/admin/imageUpload';
import AdminButton from './AdminButton';

interface ImageUploadFieldProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
}

export default function ImageUploadField({ label, value, onChange }: ImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadImage(file);
      onChange(url);
    } catch (err) {
      setError((err as Error).message ?? 'Upload failed');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  const isPlaceholder = value.includes('placeholder');

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-medium text-gray-600 uppercase tracking-wide">{label}</span>
      <div className="flex items-start gap-3">
        {value && !isPlaceholder ? (
          <img src={value} alt={label} className="w-16 h-16 object-contain border border-gray-200 rounded bg-gray-50" />
        ) : (
          <div className="w-16 h-16 flex items-center justify-center border-2 border-dashed border-gray-300 rounded bg-gray-50 text-gray-400 text-xs text-center">
            No image
          </div>
        )}
        <div className="flex flex-col gap-1 flex-1">
          <AdminButton size="sm" variant="secondary" loading={uploading} onClick={() => inputRef.current?.click()}>
            {uploading ? 'Uploading…' : 'Upload PNG / JPEG'}
          </AdminButton>
          {value && !isPlaceholder && (
            <p className="text-xs text-gray-400 truncate max-w-[200px]" title={value}>{value.split('/').pop()}</p>
          )}
          {error && <p className="text-xs text-red-500">{error}</p>}
        </div>
      </div>
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" className="sr-only" onChange={handleFile} />
    </div>
  );
}
