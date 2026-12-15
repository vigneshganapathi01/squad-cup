'use client';
import Link from 'next/link';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/lib/api';
import { Errors } from '@/lib/look';

export interface PlayerRow {
  ign: string;
  uid: string;
  mobile: string;
  email: string;
}
export const blank = (): PlayerRow => ({ ign: '', uid: '', mobile: '', email: '' });

export interface TeamPayload {
  name: string;
  players: PlayerRow[];
  sub?: PlayerRow;
  waOptIn?: boolean;
  newsOptIn?: boolean;
}

/**
 * The squad form of the demo (app.js viewRegister / playerFields). Used by registration, Wild Card invites and,
 * with `initial` + `edit`, by "Edit players" on My Team and the admin's team editor.
 */
export function TeamForm({
  uidLabel = 'Free Fire UID',
  teamSize = 4,
  onSubmit,
  submitLabel = 'Submit registration',
  loginLink = true,
  initial,
  edit = false,
  nameLocked = false,
}: {
  uidLabel?: string;
  teamSize?: number;
  onSubmit: (payload: TeamPayload) => Promise<void>;
  submitLabel?: string;
  loginLink?: boolean;
  initial?: TeamPayload;
  edit?: boolean;
  nameLocked?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [players, setPlayers] = useState<PlayerRow[]>(() => initial?.players.map((p) => ({ ...p })) ?? Array.from({ length: teamSize }, blank));
  const [sub, setSub] = useState<PlayerRow>(initial?.sub ? { ...initial.sub } : blank());
  const [agree, setAgree] = useState(edit);
  const [waOptIn, setWaOptIn] = useState(true);
  const [news, setNews] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  // The button is at the bottom of a long form: bring the problems into view.
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [error]);

  const setP = (i: number, k: keyof PlayerRow, v: string) => setPlayers((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!agree) return setError(new ApiError('Please fix:', 400, ['Please accept the rules']));
    setBusy(true);
    setError(null);
    try {
      const hasSub = Object.values(sub).some((v) => v.trim());
      await onSubmit({ name: name.trim(), players, ...(hasSub ? { sub } : {}), ...(edit ? {} : { waOptIn, newsOptIn: news }) });
    } catch (err) {
      setError(err instanceof ApiError ? err : new ApiError('Something went wrong. Please try again.', 0));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div ref={errorRef}>{error ? <Errors title="Please fix:" message={error.message} errors={error.errors} /> : null}</div>
      {loginLink && !edit ? (
        <p className="small muted" style={{ margin: '10px 0 0' }}>
          Already registered? <Link href="/login">Log in to My Team</Link>
        </p>
      ) : null}
      <form onSubmit={submit} noValidate>
        <label htmlFor="teamName">Team name *</label>
        <input
          id="teamName"
          name="teamName"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          maxLength={30}
          autoComplete="off"
          readOnly={nameLocked}
          title={nameLocked ? 'Only the organiser can change the team name' : undefined}
        />
        {players.map((p, i) => (
          <PlayerFields
            key={i}
            title={`Player ${i + 1}${i === 0 ? ' · Captain (contact)' : ''}`}
            row={p}
            uidLabel={uidLabel}
            emailRequired={i === 0}
            onChange={(k, v) => setP(i, k, v)}
          />
        ))}
        <PlayerFields
          sub
          title={
            <>
              Substitute <span className="muted">(optional)</span>
            </>
          }
          note="A 5th player who can come in for anyone. Fill In Game Name, mobile and UID, or leave it all empty."
          row={sub}
          uidLabel={uidLabel}
          onChange={(k, v) => setSub((s) => ({ ...s, [k]: v }))}
        />
        {edit ? null : (
          <>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 500, color: 'var(--ink)' }}>
              <input type="checkbox" name="waOptIn" checked={waOptIn} onChange={(e) => setWaOptIn(e.target.checked)} /> Send our Team ID and match updates to
              the captain&apos;s WhatsApp.
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 500, color: 'var(--ink)' }}>
              <input type="checkbox" name="newsOptIn" checked={news} onChange={(e) => setNews(e.target.checked)} /> Also tell the captain on WhatsApp when the
              next tournament opens. (optional)
            </label>
            <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 500, color: 'var(--ink)' }}>
              <input type="checkbox" name="agree" checked={agree} onChange={(e) => setAgree(e.target.checked)} required /> I accept the{' '}
              <Link href="/info">rules</Link> and confirm all players are 18+ or have a parent&apos;s permission.
            </label>
          </>
        )}
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn btn-lg" type="submit" disabled={busy}>
            {busy ? (edit ? 'Saving…' : 'Submitting…') : submitLabel}
          </button>
        </div>
      </form>
    </>
  );
}

export function PlayerFields({
  title,
  note,
  sub,
  row,
  uidLabel,
  emailRequired,
  onChange,
}: {
  title: React.ReactNode;
  note?: string;
  sub?: boolean;
  row: PlayerRow;
  uidLabel: string;
  emailRequired?: boolean;
  onChange: (k: keyof PlayerRow, v: string) => void;
}) {
  const star = sub ? '' : ' *';
  return (
    <div className={`player${sub ? ' player-sub' : ''}`}>
      <h4>{title}</h4>
      {note ? (
        <p className="small muted" style={{ margin: '-4px 0 8px' }}>
          {note}
        </p>
      ) : null}
      <div className="pf">
        <div>
          <label>In Game Name{star}</label>
          <input
            value={row.ign}
            onChange={(e) => onChange('ign', e.target.value)}
            required={!sub}
            maxLength={20}
            autoComplete="off"
            placeholder="As shown in Free Fire"
          />
        </div>
        <div>
          <label>Mobile{star}</label>
          <input
            value={row.mobile}
            onChange={(e) => onChange('mobile', e.target.value.replace(/\D/g, ''))}
            inputMode="numeric"
            maxLength={10}
            required={!sub}
            placeholder="10 digits"
          />
        </div>
        <div>
          <label>
            Email
            {emailRequired ? (
              ' *'
            ) : (
              <>
                {' '}
                <span className="muted">(optional)</span>
              </>
            )}
          </label>
          <input value={row.email} onChange={(e) => onChange('email', e.target.value)} type="email" required={emailRequired} />
        </div>
        <div>
          <label>
            {uidLabel}
            {star}
          </label>
          <input
            value={row.uid}
            onChange={(e) => onChange('uid', e.target.value.replace(/\D/g, ''))}
            inputMode="numeric"
            maxLength={12}
            required={!sub}
            placeholder="8–12 digits"
          />
        </div>
      </div>
    </div>
  );
}
