import type { Metadata } from 'next';
import { LoginForm } from '@/components/login-form';

export const metadata: Metadata = { title: 'Staff login', robots: { index: false } };

export default function StaffLoginPage() {
  return <LoginForm kind="staff" />;
}
