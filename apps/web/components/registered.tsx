'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar, StatusBadge } from '@/lib/look';
import type { RegisterResult } from '@/lib/types';

/** "Your team is in review" card (demo app.js viewRegistered). The new system emails a set-password link. */
export function Registered({ r, tournamentName }: { r: RegisterResult; tournamentName: string }) {
  const [copied, setCopied] = useState(false);
  const msg = `${r.name} is registered for ${tournamentName}. Team ID: ${r.code}.`;
  const wc = r.entry === 'WILDCARD';
  return (
    <div className="card ok reg-done" style={{ maxWidth: 560, margin: 'auto', textAlign: 'center' }}>
      <div className="rd-badge" aria-hidden="true">
        <svg viewBox="0 0 96 96">
          <path className="rd-hex" d="M48 5 85 26.5v43L48 91 11 69.5v-43z" />
          <path className="rd-hex2" d="M48 15 76 31v34L48 81 20 65V31z" />
          <path className="rd-chk" d="M33 49.5 43.5 60 64 38" />
        </svg>
      </div>
      <div className="rd-eb">{r.status === 'WAITLIST' ? 'On the waitlist' : 'Slot locked in'}</div>
      <h1>Your team is in review</h1>
      {wc ? (
        <div className="notice" style={{ textAlign: 'left', marginBottom: 10 }}>
          ★ <b>Wild Card entry received.</b> The organiser will approve it and place your team in its stage. Until then, your team is not shown on
          the public site.
        </div>
      ) : null}
      <div className="rd-id">
        <Avatar name={r.name} logoUrl={r.logoUrl} size={64} />
        <div className="rd-id-t">
          <span>Team ID</span>
          <div className="big-code">{r.code}</div>
        </div>
        <button
          className="btn small ghost"
          onClick={() => navigator.clipboard?.writeText(r.code).then(() => setCopied(true), () => undefined)}
        >
          {copied ? 'Copied' : 'Copy ID'}
        </button>
      </div>
      <p>
        {r.name} ·{' '}
        {wc ? (
          <>
            <span className="badge b-wc">Wild Card</span> <StatusBadge status={r.status} />
          </>
        ) : r.status === 'WAITLIST' ? (
          <>
            <span className="badge b-warn">Waitlist</span> All slots are full right now.
          </>
        ) : (
          <>
            Slot {r.slotNo} · <StatusBadge status={r.status} />
          </>
        )}
      </p>
      <div className="notice" style={{ textAlign: 'left' }}>
        {r.manager ? (
          <>
            Manager ID: <b>{r.manager.code}</b>
            <br />
            {r.manager.hasLogin ? (
              <>This team is now in your list. Log in on <b>My Team</b> with the password you already have.</>
            ) : (
              <>📧 We emailed a link to <b>{r.manager.emailTo}</b> to set your manager password. Then log in on <b>My Team</b> with your email or Manager ID.</>
            )}
            <br />
            The captain gets a separate link for the team login at <b>{r.emailTo}</b>.
          </>
        ) : (
          <>
            📧 We emailed a link to <b>{r.emailTo}</b> to set your team password. Check spam if you don&apos;t see the email in a few minutes.
            <br />
            Then log in on <b>My Team</b> with your captain email or Team ID and that password.
          </>
        )}
      </div>
      <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}>
        <Link className="btn" href="/login">
          Open My Team
        </Link>
        <a className="btn ghost" target="_blank" rel="noopener" href={`https://wa.me/?text=${encodeURIComponent(msg)}`}>
          Share on WhatsApp
        </a>
      </div>
    </div>
  );
}
