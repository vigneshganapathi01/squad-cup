'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError, mediaSrc } from '@/lib/api';
import { scrollTop } from './v3-look';
import type { Competition } from '@/lib/competition';
import { RULES_FAIR, RULES_MATCH } from '@/lib/rules';
import { IMAGE_TYPES, logoFile, uploadMedia } from '@/lib/upload';
import { Ask } from './ask';
import { BracketEditor } from './admin-bracket';
import { DemoData } from './admin-team-tools';

export interface StaffTournament {
  id: string;
  slug: string;
  name: string;
  status: string;
  capacity: number;
  wildcardSlots: number;
  regOpen: boolean;
  organiser: string | null;
  prizePool: string | null;
  regOpensAt: string | null;
  regClosesAt: string | null;
  startsAt: string | null;
  rules: string | null;
  rulesMatch: string | null;
  rulesFair: string | null;
  notifyPaused: boolean;
  logoUrl: string | null;
  /** This person's dashboard banner, else the one for everyone (null = the standard picture). */
  bannerUrl: string | null;
}

/** <input type="datetime-local"> wants local time without a zone; the API takes ISO. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);
const tidyLines = (s: string) =>
  s
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .join('\n');

/** Admin → Settings (demo viewSettings): tournament details, logo, bracket format, rules and the registration switch. */
export function Settings({ t, onSaved }: { t: StaffTournament; onSaved: () => void }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<null | boolean>(null);
  const [comp, setComp] = useState<Competition | null>(null);
  const [stamp, setStamp] = useState(0);
  const loadComp = () => api<Competition>(`/admin/tournaments/${t.id}/competition`).then((c) => (setComp(c), setStamp((n) => n + 1)), () => undefined);
  useEffect(() => {
    void loadComp();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t.id]);

  async function run(f: () => Promise<unknown>, done: string) {
    setBusy(true);
    setMsg(null);
    try {
      await f();
      setMsg({ ok: true, text: done });
      onSaved();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : 'Could not save.' });
    } finally {
      setBusy(false);
      scrollTop();
    }
  }
  const patch = (body: Record<string, unknown>, done: string) => run(() => api(`/admin/tournaments/${t.id}`, { method: 'PATCH', json: body }), done);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k) ?? '').trim();
    // The standard rules are not stored, so they stay up to date; only the admin's own list is.
    const list = (k: string, standard: string[]) => {
      const v = tidyLines(text(k));
      return !v || v === standard.join('\n') ? null : v;
    };
    await patch(
      {
        name: text('name'),
        organiser: text('organiser') || null,
        prizePool: text('prizePool') || null,
        regOpensAt: fromLocal(text('regOpensAt')),
        regClosesAt: fromLocal(text('regClosesAt')),
        startsAt: fromLocal(text('startsAt')),
        notifyPaused: !!fd.get('notifyPaused'),
        rulesMatch: list('rulesMatch', RULES_MATCH),
        rulesFair: list('rulesFair', RULES_FAIR),
        rules: text('rules') || null,
      },
      'Settings saved.',
    );
  }

  const setLogo = (file: File | undefined) =>
    file &&
    run(async () => {
      const m = await uploadMedia(t.id, await logoFile(file), 'logo');
      await api(`/admin/tournaments/${t.id}/logo`, { method: 'PUT', json: { mediaId: m.id } });
    }, 'Logo saved.');

  const open = t.regOpen && t.status === 'REGISTRATION';
  return (
    <>
      <h1>Settings</h1>
      {msg ? <div className={msg.ok ? 'notice' : 'errors'}>{msg.text}</div> : null}

      <div className="card">
        <div className="row between">
          <div>
            <h2 style={{ margin: 0 }}>Registration</h2>
            <p className="sub" style={{ margin: '4px 0 0' }}>
              {open
                ? 'Open: teams can register now.'
                : t.status === 'DRAFT'
                  ? 'Hidden: the tournament is not shown to visitors yet.'
                  : 'Closed: the form is off.'}
            </p>
          </div>
          <button type="button" className={`btn ${open ? 'red' : 'green'}`} disabled={busy} onClick={() => setAsk(!open)}>
            {open ? 'Close registration' : 'Open registration'}
          </button>
        </div>
      </div>
      {ask !== null ? (
        <Ask
          msg={ask ? 'Open registration? The tournament becomes visible and teams can register.' : 'Close registration? The form stops taking new teams.'}
          onNo={() => setAsk(null)}
          onYes={() => {
            const o = ask;
            setAsk(null);
            void patch(o ? { status: 'REGISTRATION', regOpen: true } : { regOpen: false }, o ? 'Registration is open.' : 'Registration is closed.');
          }}
        />
      ) : null}

      <div className="grid g2" style={{ alignItems: 'start' }}>
        <form className="card" onSubmit={save} key={t.id}>
          <h3>Tournament</h3>
          <label>
            Tournament name
            <input name="name" defaultValue={t.name} required minLength={3} maxLength={120} />
          </label>
          <label>
            Prize pool (shown on the site)
            <input name="prizePool" defaultValue={t.prizePool ?? ''} maxLength={80} placeholder="₹50,000" />
          </label>
          <label>
            Organiser
            <input name="organiser" defaultValue={t.organiser ?? ''} maxLength={120} />
          </label>
          <label>
            Tournament starts
            <input name="startsAt" type="datetime-local" defaultValue={toLocal(t.startsAt)} />
          </label>
          <div className="pf">
            <label>
              Registration opens
              <input name="regOpensAt" type="datetime-local" defaultValue={toLocal(t.regOpensAt)} />
            </label>
            <label>
              Registration closes
              <input name="regClosesAt" type="datetime-local" defaultValue={toLocal(t.regClosesAt)} />
            </label>
          </div>
          <label className="check" style={{ color: 'var(--ink)' }}>
            <input type="checkbox" name="notifyPaused" defaultChecked={t.notifyPaused} /> Pause automatic WhatsApp messages
          </label>
          <p className="small muted" style={{ margin: '2px 0 0' }}>
            While paused, new messages wait on the WhatsApp page. You can still send them by hand. Emails are not paused.
          </p>

          <h3 style={{ marginTop: 20 }}>Tournament logo</h3>
          <div className="row">
            {t.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="set-logo" src={mediaSrc(t.logoUrl)} alt="Tournament logo" />
            ) : (
              <span className="set-logo none">JC</span>
            )}
            <div>
              <input
                type="file"
                accept={IMAGE_TYPES}
                aria-label="Upload tournament logo"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void setLogo(f);
                }}
              />
              <p className="small muted" style={{ margin: '4px 0 0' }}>
                PNG, JPG or WEBP. It is saved as soon as you choose it and shown on the Overview and in the admin panel. The top bar always shows the Justice Arena logo.
                {t.logoUrl ? (
                  <>
                    {' '}
                    <a
                      href="#remove-logo"
                      onClick={(e) => {
                        e.preventDefault();
                        void run(() => api(`/admin/tournaments/${t.id}/logo`, { method: 'PUT', json: { mediaId: null } }), 'Logo removed.');
                      }}
                    >
                      Remove logo
                    </a>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <h3 style={{ marginTop: 20 }}>Rules page</h3>
          <label>
            Match day rules (one per line)
            <textarea name="rulesMatch" rows={5} maxLength={4000} defaultValue={t.rulesMatch || RULES_MATCH.join('\n')} />
          </label>
          <label>
            Fair play rules (one per line)
            <textarea name="rulesFair" rows={4} maxLength={4000} defaultValue={t.rulesFair || RULES_FAIR.join('\n')} />
          </label>
          <label>
            More rules or notes (optional, shown under the lists)
            <textarea name="rules" rows={3} defaultValue={t.rules ?? ''} maxLength={20000} />
          </label>
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" disabled={busy}>
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </form>

        <div>
          {comp ? (
            <BracketEditor
              key={`${stamp}:${t.capacity}:${t.wildcardSlots}`}
              c={comp}
              slots={t.capacity}
              wildCards={t.wildcardSlots}
              busy={busy}
              onSave={(body, done) =>
                run(async () => {
                  setComp(await api<Competition>(`/admin/tournaments/${t.id}/format`, { method: 'PUT', json: body }));
                  setStamp((n) => n + 1);
                }, done)
              }
            />
          ) : (
            <div className="card">
              <p className="muted">Loading the bracket…</p>
            </div>
          )}
          <DemoData
            tournamentId={t.id}
            onChanged={() => {
              void loadComp();
              onSaved();
            }}
          />
        </div>
      </div>
    </>
  );
}
