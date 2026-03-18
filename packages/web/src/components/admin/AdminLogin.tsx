import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminLogin } from '@/api/admin/auth';
import { useAdminStore } from '@/store/adminStore';
import { AdminInput } from './shared/AdminInput';
import AdminButton from './shared/AdminButton';

export default function AdminLogin() {
  const navigate = useNavigate();
  const setAuth = useAdminStore((s) => s.setAuth);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await adminLogin(email, password);
      setAuth(res.token, res.admin);
      navigate('/admin/characters', { replace: true });
    } catch (err) {
      setError((err as Error).message ?? 'Login failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-100 flex items-center justify-center">
      <div className="bg-white rounded-lg shadow-md p-8 w-full max-w-sm">
        <h1 className="text-xl font-semibold text-gray-800 mb-1">MagicBedtime Admin</h1>
        <p className="text-sm text-gray-500 mb-6">Sign in to manage content</p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <AdminInput
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            required
          />
          <AdminInput
            label="Password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
          {error && <p className="text-sm text-red-500 bg-red-50 px-3 py-2 rounded">{error}</p>}
          <AdminButton type="submit" loading={loading} className="w-full justify-center mt-2">
            Sign In
          </AdminButton>
        </form>
      </div>
    </div>
  );
}
