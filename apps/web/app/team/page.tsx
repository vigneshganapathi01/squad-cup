'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { logout } from '@/lib/api';
import { Avatar, StatusBadge } from '@/lib/look';
import type { Member, TeamStatus } from '@/lib/types';
import { useAuthed } from '@/lib/use-session';
import { TeamComplaints } from '@/components/team-complaints';
import { TeamSwitch } from '@/components/team-switch';
import { TeamLogoCard } from '@/components/team-logo-card';
import { SquadCard, SubRequestCard } from '@/components/team-squad';
import { TeamMatches, useTeamMatches, type TeamStage } from '@/components/team-matches';

interface MyTeam {
  id: string;
  manager: { name: string; code: string } | null;
  /** True when the manager is logged in (false for the captain of a managed team). */
  asManager: boolean;
  /** All active teams of the logged-in manager (empty for a captain). */
  teams: Array<{ id: string; code: string; name: string; status: TeamStatus }>;
  code: string;
  name: string;
  logoUrl: string | null;
  entry: 'SLOT' | 'WILDCARD';
  status: TeamStatus;
  slotNo: number | null;
  tournament: { slug: string; name: string };
  members: Member[];
}

// Demo app.js nextAction(): the big status box at the top of My Team (registration phase only for now).
function nextAction(t: MyTeam, stages: TeamStage[] | null) {
  const cur = stages?.[0];
  if (t.status === 'APPROVED' && cur) {
    const next = cur.matches.find((m) => !m.result && m.status !== 'SKIPPED');
    if (cur.stageStatus === 'DONE') return { label: cur.stage, main: 'Stage finished', sub: 'See Standings for who went through.' };
    if (next)
      return {
        label: `${cur.stage} · ${cur.group}`,
        main: `Next: Match ${next.no}`,
        sub: next.room ? `Room ${next.room.roomId} · Password ${next.room.roomPassword}` : 'Room details appear 15 minutes before the start.',
      };
    return { label: `${cur.stage} · ${cur.group}`, main: 'All your matches are played', sub: 'Waiting for the final results.' };
  }
  if (t.status === 'PENDING')
    return {
      label: 'Status',
      main: 'Waiting for admin approval',
      sub: t.entry === 'WILDCARD' ? 'Your Wild Card entry has been received.' : `Slot ${t.slotNo} is reserved for you.`,
    };
  if (t.status === 'WAITLIST') return { label: 'Status', main: 'On the waitlist', sub: 'You get a slot if a registered team drops out.' };
  if (t.status === 'REJECTED') return { label: 'Status', main: 'Registration rejected', sub: '' };
  if (t.status === 'WITHDRAWN') return { label: 'Status', main: 'Team withdrawn', sub: 'Ask the organiser if this is a mistake.' };
  return { label: 'Approved ✅', main: 'Groups are being prepared', sub: 'You will see your group and slot here.' };
}

export default function TeamPage() {
  const router = useRouter();
  const { data: t, state, error, reload } = useAuthed<MyTeam>('/team/me');
  const tm = useTeamMatches();

  if (state === 'login')
    return (
      <div className="card glass" style={{ maxWidth: 420, margin: 'auto' }}>
        <h1>My Team</h1>
        <p className="sub">Please log in as your team.</p>
        <Link className="btn" href="/login">
          Log in
        </Link>
      </div>
    );
  if (state === 'error') return <div className="errors">{error}</div>;
  if (!t) return <p className="muted">Loading…</p>;

  const na = nextAction(t, tm.data);
  const out = async () => {
    await logout();
    router.push('/login');
  };
  return (
    <>
      <div className="row between">
        <div className="row" style={{ gap: 14 }}>
          <Avatar name={t.name} logoUrl={t.logoUrl} size={64} />
          <div>
            <h1>
              {t.name} {t.entry === 'WILDCARD' ? <span className="badge b-wc">Wild Card</span> : null}
            </h1>
            <p className="sub">
              Team ID {t.code} {t.slotNo ? `· Slot ${t.slotNo}` : ''} · <StatusBadge status={t.status} />
            </p>
          </div>
        </div>
        <button className="btn ghost small" onClick={out}>
          Log out
        </button>
      </div>
      {t.asManager && t.manager ? <TeamSwitch current={t.id} teams={t.teams} manager={t.manager} /> : null}
      <div className="next">
        <div className="label">{na.label}</div>
        <div className="main">{na.main}</div>
        <div className="muted">{na.sub}</div>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <SquadCard name={t.name} status={t.status} members={t.members} onSaved={reload} />
        <div className="card">
          <h3>{t.tournament.name}</h3>
          <p className="small muted">
            {tm.data?.length
              ? 'Your group, matches, room details and results are below.'
              : 'Your group, room details and results appear here once the matches start.'}
          </p>
        </div>
      </div>
      {t.status === 'PENDING' || t.status === 'WAITLIST' || (t.status === 'APPROVED' && !t.logoUrl) ? (
        <TeamLogoCard logoUrl={t.logoUrl} onSaved={reload} />
      ) : null}
      {tm.data ? <TeamMatches data={tm.data} reload={tm.reload} /> : null}
      {t.status === 'APPROVED' ? <SubRequestCard members={t.members} /> : null}
      {t.status === 'APPROVED' ? <TeamComplaints stages={tm.data ?? []} /> : null}
    </>
  );
}
