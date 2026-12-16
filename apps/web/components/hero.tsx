'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { mediaSrc } from '@/lib/api';
import { Avatar, fmtDate, fmtTime, Icon, tournamentPlan } from '@/lib/look';
import type { PublicTeam, TournamentInfo } from '@/lib/types';
import { useCompetition } from './competition-views';

/** Live countdown boxes (Days, Hours, Mins, Secs); each number flips when it changes, like the demo's ui.js. */
export function Countdown({ at }: { at: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const t = Math.max(0, new Date(at).getTime() - (now ?? Date.now()));
  const pad = (n: number) => (n < 10 ? '0' + n : '' + n);
  const vals: Array<[string, string]> = [
    [String(Math.floor(t / 864e5)), 'Days'],
    [pad(Math.floor(t / 36e5) % 24), 'Hours'],
    [pad(Math.floor(t / 6e4) % 60), 'Mins'],
    [pad(Math.floor(t / 1e3) % 60), 'Secs'],
  ];
  return (
    <div className="cd">
      {vals.map(([v, l]) => (
        <div key={l}>
          {/* a new key on change restarts the flip animation */}
          <b key={now === null ? 'x' : v} className={now === null ? undefined : 'flip'} suppressHydrationWarning>
            {v}
          </b>
          <span>{l}</span>
        </div>
      ))}
    </div>
  );
}

const TABS: Array<[href: string, label: string, key: string]> = [
  ['/', 'Overview', 'overview'],
  ['/register', 'Register', 'register'],
  ['/groups', 'Group Stage', 'groups'],
  ['/schedule', 'Matches', 'schedule'],
  ['/leaderboard', 'Standings', 'leaderboard'],
  ['/bracket', 'Bracket', 'bracket'],
  ['/info', 'Rules', 'info'],
];

/** Tournament header of the public pages (demo app.js hero()), in its before-the-start state. */
export function Hero({ t, route, teams }: { t: TournamentInfo; route: string; teams?: PublicTeam[] | null }) {
  // The real bracket (a template, or the admin's path) once the competition loads; the default plan until then.
  const { c } = useCompetition(t.status === 'DRAFT' ? undefined : t.slug);
  const path = c ? c.plan.map((p) => p.entering) : tournamentPlan(t.capacity, t.wildcardSlots).path;
  const ms = c ? c.stages.flatMap((st) => st.groups.flatMap((g) => g.matches)).filter((m) => m.resultStatus === 'APPROVED') : [];
  const kills = ms.reduce((a, m) => a + m.results.reduce((b, r) => b + (r.noShow ? 0 : r.kills), 0), 0);
  const started = !!c?.stages.length;
  const approved = (teams ?? []).filter((x) => x.status === 'APPROVED');
  const shown = approved.slice(0, 4);
  // Like the demo (ui.js heroCd): the countdown sits in the header on the Overview page only.
  const startsLater = route === 'overview' && !started && !!t.startsAt && new Date(t.startsAt).getTime() > Date.now();
  const running = c?.stages.find((s) => s.status === 'published');
  const [label, cls] = running
    ? [`${running.name} in progress`, 'b-bad b-live']
    : started && c!.stages.every((s) => s.status === 'done') && c!.stages[c!.stages.length - 1].final
      ? ['Finished', 'b-ok']
      : t.regOpen
        ? ['Registration open', 'b-ok']
        : ['Registration closed', 'b-warn'];

  useEffect(() => {
    document.documentElement.classList.toggle('hero-cd', startsLater);
    return () => document.documentElement.classList.remove('hero-cd');
  }, [startsLater]);

  return (
    <section className="th">
      <div className="th-art" aria-hidden="true" />
      <div className="th-in">
        <div className="th-logo">
          {t.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mediaSrc(t.logoUrl)} alt="" />
          ) : (
            <Icon name="cup" />
          )}
        </div>
        <div className="th-main">
          <div className="th-title">
            <h1>Justice Arena</h1>
          </div>
          <div className="th-meta">
            <span>
              <Icon name="pad" /> {t.game.name}
            </span>
            <span>
              <Icon name="users" /> {t.slotsFilled}/{t.capacity} Teams ({t.game.teamSize}v{t.game.teamSize} squad)
            </span>
            <span>
              <Icon name="cup" /> {c?.format.templateLabel ? `${c.format.templateLabel}: ` : 'Groups of 12: '}
              {path.join(' → ')} teams
            </span>
            {t.startsAt ? (
              <span>
                <Icon name="cal" /> {fmtDate(t.startsAt)}
              </span>
            ) : null}
            <span className={`badge ${cls}`}>{label}</span>
            {shown.length ? (
              <span className="th-avs">
                {shown.map((x) => (
                  <Avatar key={x.code} name={x.name} logoUrl={x.logoUrl} size={26} />
                ))}
                {approved.length > 4 ? <em>+{approved.length - 4}</em> : null}
              </span>
            ) : null}
          </div>
        </div>
        <div className="th-side">
          {t.organiser ? (
            <div className="th-org">
              <span>Organized by</span>
              {t.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="org-logo" src={mediaSrc(t.logoUrl)} alt="" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="org-logo" src="/art/justice-arena-favicon.png" alt="" />
              )}
              <b>{t.organiser}</b>
            </div>
          ) : null}
          <div className="row">
            {t.regOpen ? (
              <Link className="btn" href="/register">
                Register now
              </Link>
            ) : (
              <Link className="btn" href="/info">
                Rules
              </Link>
            )}
          </div>
        </div>
      </div>
      <div className={`th-stats${startsLater ? ' has-cd' : ''}`}>
        <div>
          <Icon name="coin" />
          <b>{t.prizePool || 'Free'}</b>
          <span>Prize pool</span>
        </div>
        <div>
          <Icon name="users" />
          <b>
            {t.slotsFilled}/{t.capacity}
          </b>
          <span>Slots filled</span>
        </div>
        <div>
          <Icon name="pad" />
          <b>{ms.length}</b>
          <span>Matches played</span>
        </div>
        <div>
          <Icon name="skull" />
          <b>{kills}</b>
          <span>Total kills</span>
        </div>
        {startsLater ? (
          <div className="th-cd">
            <div className="th-cd-l">
              <b>Starts in</b>
              <span>
                {fmtDate(t.startsAt)} · {fmtTime(t.startsAt!)} IST
              </span>
            </div>
            <Countdown at={t.startsAt!} />
          </div>
        ) : null}
      </div>
      <nav className="ptabs">
        {TABS.filter(([, , k]) => (k !== 'register' || t.regOpen) && (started || !['groups', 'schedule', 'leaderboard'].includes(k))).map(([href, l, k]) => (
          <Link key={k} href={href} className={route === k ? 'on' : ''}>
            {l}
          </Link>
        ))}
      </nav>
    </section>
  );
}
