'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Countdown } from '@/components/hero';
import { PublicPage } from '@/components/public-page';
import { Registered } from '@/components/registered';
import { scrollTop } from '@/components/v3-look';
import { TeamForm } from '@/components/team-form';
import { api } from '@/lib/api';
import { fmtDate, fmtTime } from '@/lib/look';
import { markTeamDevice } from '@/lib/team-flag';
import { useT } from '@/lib/tournament-context';
import type { RegisterResult, TournamentInfo } from '@/lib/types';

/** Registration as a pop-up over the page (demo app.js viewRegister + ui.js decorate). */
function Register({ t, onDone }: { t: TournamentInfo; onDone: (r: RegisterResult) => void }) {
  const router = useRouter();
  const close = () => router.push('/');
  const left = Math.max(0, t.capacity - t.slotsFilled);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.add('reg-popup');
    const key = (e: KeyboardEvent) => e.key === 'Escape' && router.push('/');
    document.addEventListener('keydown', key);
    return () => {
      html.classList.remove('reg-popup');
      document.removeEventListener('keydown', key);
    };
  }, [router]);

  const startsLater = !!t.startsAt && new Date(t.startsAt).getTime() > Date.now();
  return (
    <div className="reg">
      <div className="reg-backdrop" aria-hidden="true" onClick={close} />
      <div className="card glass" role="dialog" aria-modal="true" aria-label="Squad registration">
        <button type="button" className="reg-close" aria-label="Close registration" onClick={close}>
          &times;
        </button>
        <div className="eyebrow">Squad registration</div>
        <h2 style={{ margin: '4px 0 14px' }}>Enter your team</h2>
        <div className="slots">
          <span>
            <b style={{ color: 'var(--ink)' }}>{left}</b> of {t.capacity} slots left
          </span>
          <div className="bar">
            <i style={{ width: `${t.capacity ? Math.min(100, (t.slotsFilled / t.capacity) * 100) : 0}%` }} />
          </div>
        </div>
        {!t.regOpen ? (
          <div className="notice" style={{ marginTop: 12 }}>
            Registration is closed.
          </div>
        ) : (
          <>
            {left === 0 ? (
              <div className="notice" style={{ marginTop: 12 }}>
                All slots are full. You can still register and join the <b>waitlist</b>; you get a slot if a team drops out.
              </div>
            ) : null}
            <TeamForm
              uidLabel={t.game.uidLabel}
              teamSize={t.game.teamSize}
              onSubmit={async (team) => {
                const r = await api<RegisterResult>(`/tournaments/${t.slug}/registrations`, { method: 'POST', json: team });
                markTeamDevice();
                onDone(r);
              }}
            />
          </>
        )}
      </div>
      <aside className="reg-side">
        <div className="card glass prize-card">
          <div className="eyebrow">Prize pool</div>
          <div className="prize">{t.prizePool || 'Free entry'}</div>
          <div className="muted small">Free entry · Squad of {t.game.teamSize}</div>
        </div>
        {startsLater ? (
          <div className="card glass">
            <div className="eyebrow">Tournament starts in</div>
            <Countdown at={t.startsAt!} />
            <div className="small muted">
              {fmtDate(t.startsAt)} · {fmtTime(t.startsAt!)} IST
            </div>
          </div>
        ) : null}
        <div className="card glass">
          <div className="eyebrow">How it works</div>
          <ol className="steps">
            <li>
              <b>Register</b>
              <span>Fill in your team and {t.game.teamSize} players.</span>
            </li>
            <li>
              <b>Get approved</b>
              <span>Save your Team ID. We check every entry.</span>
            </li>
            <li>
              <b>Check in &amp; play</b>
              <span>Room ID appears on My Team before each match.</span>
            </li>
          </ol>
        </div>
        {t.regClosesAt ? (
          <div className="small muted" style={{ textAlign: 'center' }}>
            Registration closes {fmtDate(t.regClosesAt)}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

export default function RegisterPage() {
  const { data: t } = useT();
  const [done, setDone] = useState<RegisterResult | null>(null);
  useEffect(() => {
    if (done) scrollTop();
  }, [done]);
  // After sending, the demo shows only the "in review" card (its own #/registered page, without the header).
  if (done && t) return <Registered r={done} tournamentName={t.name} />;
  return <PublicPage route="register">{(x) => <Register t={x} onDone={setDone} />}</PublicPage>;
}
