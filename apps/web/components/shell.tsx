'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { mediaSrc } from '@/lib/api';
import { MARK_PATHS, RAIL_ICON } from '@/lib/icons';
import { oldLinkPage } from '@/lib/old-links';
import { isTeamDevice } from '@/lib/team-flag';
import { TournamentProvider, useT } from '@/lib/tournament-context';

// Same frame as squad-cup-demo-site/index.html: top bar, rail (shown as the top navigation by elite.css), main#app, footer.
const RAIL: Array<[key: string, href: string, label: string, cls?: string] | null> = [
  ['register', '/register', 'Register', 'rail-reg'],
  ['overview', '/', 'Overview'],
  ['groups', '/groups', 'Group Stage'],
  ['schedule', '/schedule', 'Matches'],
  null,
  ['leaderboard', '/leaderboard', 'Standings'],
  ['bracket', '/bracket', 'Bracket'],
  ['info', '/info', 'Rules'],
  null,
  ['my-team', '/login', 'My Team'],
  ['staff', '/staff/login', 'Staff login', 'rail-staff'],
];

function routeKey(path: string) {
  if (path === '/' || path === '') return 'overview';
  if (path.startsWith('/login') || path.startsWith('/team')) return 'my-team';
  if (path.startsWith('/staff')) return 'staff';
  return path.split('/')[1];
}

function Frame({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '/';
  const { data: t } = useT();
  const key = routeKey(path);
  const [teamDevice, setTeamDevice] = useState(false);
  const admin = path.startsWith('/admin');

  // Buttons in the approved WhatsApp messages use the old site's addresses (/#/my-team).
  const router = useRouter();
  useEffect(() => {
    const go = () => {
      const page = window.location.pathname === '/' ? oldLinkPage(window.location.hash) : null;
      if (page) router.replace(page);
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [router]);

  // Before the first stage is published the pages show the registration layout (app.css html.pre-start).
  const started = !!t?.started;
  useEffect(() => {
    document.documentElement.classList.toggle('pre-start', !started);
  }, [started]);
  useEffect(() => setTeamDevice(isTeamDevice()), [path]);
  useEffect(() => {
    document.body.classList.toggle('is-admin', admin);
    window.scrollTo(0, 0);
  }, [admin, path]);

  return (
    <>
      <div className="stage-art" aria-hidden="true" />
      <div className="frame">
        <header className="top">
          <Link className="brand" href="/">
            {t?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={mediaSrc(t.logoUrl)} alt="" style={{ objectFit: 'contain' }} />
            ) : (
              <span className="logo">
                <svg className="sc-mark" viewBox="0 0 64 64" aria-hidden="true">
                  {MARK_PATHS.map((d) => (
                    <path key={d} d={d} />
                  ))}
                </svg>
              </span>
            )}{' '}
            <span id="brandName">{t?.name ?? 'Justice Cup Season 2'}</span>
          </Link>
          <div className="top-title" id="topTitle">
            {admin ? 'Admin' : 'Tournament'}
          </div>
          <Link href="/staff/login" className="staff">
            + Staff
          </Link>
        </header>
        <aside className="rail" aria-label="Sections">
          {RAIL.map((r, i) => {
            if (!r) return <i key={i} />;
            const [k, href, label, cls] = r;
            const hidden = (k === 'register' && !(t?.regOpen ?? true)) || (k === 'my-team' && !teamDevice && key !== 'my-team');
            return (
              <Link key={k} href={href} data-r={k} title={label} className={[cls, key === k ? 'on' : ''].filter(Boolean).join(' ') || undefined} hidden={hidden}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={RAIL_ICON[k]} />
                </svg>
                <span className="rail-lbl">{label}</span>
              </Link>
            );
          })}
          <span className="rail-v">v 1.0</span>
        </aside>
        <main id="app">{children}</main>
        <div id="toast" role="status" aria-live="polite" />
        <footer className="foot">
          Community tournament for Free Fire players · Not affiliated with Garena · Team icons:{' '}
          <a href="https://game-icons.net" target="_blank" rel="noopener">
            game-icons.net
          </a>{' '}
          (CC BY 3.0) · <span id="modeNote">Live</span>
        </footer>
      </div>
    </>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <TournamentProvider>
      <Frame>{children}</Frame>
    </TournamentProvider>
  );
}
