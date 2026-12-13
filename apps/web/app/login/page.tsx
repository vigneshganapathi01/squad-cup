import type { Metadata } from 'next';
import { LoginForm } from '@/components/login-form';

export const metadata: Metadata = { title: 'My Team' };

export default function TeamLoginPage() {
  return <LoginForm kind="team" />;
}
