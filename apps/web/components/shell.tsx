'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { RAIL_ICON } from '@/lib/icons';
import { oldLinkPage } from '@/lib/old-links';
import { isTeamDevice } from '@/lib/team-flag';
import { TournamentProvider, useT } from '@/lib/tournament-context';
import { MoreButton, MoreSheet, PhoneBar, scrollTop, useMainButton, useSideHeight } from './v3-look';

// The V3 frame (ui-work branch, demo/index.html): top bar, side menu (bottom bar on phones), main#app, footer.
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

/** Sections in the phone's "More" sheet (the bottom bar shows the others). */
const MORE = ['bracket', 'info', 'my-team', 'register', 'staff'];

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
    scrollTop();
  }, [admin, path]);
  // data-mr = the open section, so the stylesheet can style each page (V3).
  useEffect(() => document.documentElement.setAttribute('data-mr', key), [key]);
  const [more, setMore] = useState(false);
  const closeMore = useCallback(() => setMore(false), []);
  useEffect(() => setMore(false), [path]);
  useMainButton();
  useSideHeight(path);

  const isHidden = (k: string) => (k === 'register' && !(t?.regOpen ?? true)) || (k === 'my-team' && !teamDevice && key !== 'my-team');
  const sheet = RAIL.flatMap((r) => (r && MORE.includes(r[0]) && !isHidden(r[0]) ? [{ key: r[0], href: r[1], label: r[2] }] : [])).sort(
    (a, b) => MORE.indexOf(a.key) - MORE.indexOf(b.key),
  );

  return (
    <>
      <div className="stage-art" aria-hidden="true" />
      <div className="frame">
        <header className="top">
          <PhoneBar t={t} />
          <Link className="brand" href="/" aria-label="Justice Arena home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="ja-full" src="/art/justice-arena.png" width={853} height={108} alt="" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="ja-icon" src="/art/justice-arena-icon.png" width={178} height={80} alt="" />
          </Link>
          <div className="top-title" id="topTitle">
            {admin ? 'Admin' : 'Tournament'}
          </div>
        </header>
        <aside className="rail" aria-label="Sections">
          {RAIL.map((r, i) => {
            if (!r) return <i key={i} />;
            const [k, href, label, cls] = r;
            return (
              <Link key={k} href={href} data-r={k} title={label} className={[cls, key === k ? 'on' : ''].filter(Boolean).join(' ') || undefined} hidden={isHidden(k)}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d={RAIL_ICON[k]} />
                </svg>
                <span className="rail-lbl">{label}</span>
              </Link>
            );
          })}
          <span className="rail-v">v 1.0</span>
          <MoreButton on={MORE.includes(key) && !(key === 'register' && !isHidden('register'))} open={more} onToggle={() => setMore((x) => !x)} />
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
      <MoreSheet links={sheet} current={key} open={more} onClose={closeMore} />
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
