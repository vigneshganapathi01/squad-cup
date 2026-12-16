'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '@/lib/api';
import type { Competition } from '@/lib/competition';
import { Ask } from './ask';

// Admin → WhatsApp (demo viewWhatsapp): sending status, the 16 message templates and the captain messages.
interface WaRow {
  key: string;
  template: string;
  team: string;
  mobile: string;
  text: string;
  at: string;
  sent: boolean;
  status: 'pending' | 'sent' | 'failed';
  auto: boolean;
  optIn: boolean;
  error: string | null;
}
interface Messages {
  email: { pending: number; sent: number; failed: number };
  failed: Array<{ to: string; template: string; error: string | null; at: string }>;
  whatsapp: WaRow[];
  auto: { on: boolean; paused: boolean; sentToday: number; cap: number; optedIn: number; news: number; teams: number };
}
interface Templates {
  footer: string;
  site: string;
  full: boolean;
  team: { id: string; name: string } | null;
  teams: Array<{ id: string; name: string }>;
  templates: Array<{
    name: string;
    category: 'Utility' | 'Marketing';
    when: string;
    button?: string;
    path?: string;
    body: string;
    backup: string;
    values: string[];
  }>;
}
type Filter = 'pending' | 'sent' | 'failed' | 'all';
const TABS: Array<[Filter, string]> = [
  ['pending', 'To send'],
  ['sent', 'Sent'],
  ['failed', 'Failed'],
  ['all', 'All'],
];
const PAGE = 100;
const ist = (d: string) =>
  new Date(d).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const text = (e: unknown, other: string) => (e instanceof ApiError ? e.message : other);

export function AdminWhatsapp({ tournamentId, onChanged }: { tournamentId: string; onChanged: () => void }) {
  const base = `/admin/tournaments/${tournamentId}`;
  const [data, setData] = useState<Messages | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('pending');
  const [limit, setLimit] = useState(PAGE);
  const [log, setLog] = useState(false);
  const [ask, setAsk] = useState<{ msg: string; go: () => void } | null>(null);
  const load = () =>
    api<Messages>(`${base}/messages`).then(
      (d) => setData(d),
      (e) => setErr(text(e, 'Could not load the messages.')),
    );
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);

  async function attempt(f: () => Promise<string>, other: string) {
    setErr(null);
    setNote(null);
    try {
      setNote(await f());
    } catch (e) {
      setErr(text(e, other));
    }
    onChanged();
  }
  if (!data) return err ? <div className="errors">{err}</div> : <p className="muted">Loading…</p>;

  const rows = (f: Filter) => (f === 'all' ? data.whatsapp : data.whatsapp.filter((w) => w.status === f));
  const waiting = rows('pending');
  const failed = rows('failed');
  const list = rows(filter);
  const a = data.auto;
  const mark = (keys: Set<string>) =>
    setData((d) => (d ? { ...d, whatsapp: d.whatsapp.map((x) => (keys.has(x.key) ? { ...x, sent: true, status: 'sent' as const, error: null } : x)) } : d));

  // A real link opens WhatsApp (no pop-up blocker); the click also marks the message as sent.
  const link = (w: WaRow) => `https://wa.me/${w.mobile.length === 10 ? '91' + w.mobile : w.mobile}?text=${encodeURIComponent(w.text)}`;
  const opened = (w: WaRow) =>
    attempt(async () => {
      await api(`${base}/whatsapp-sent`, { method: 'POST', json: { key: w.key, mobile: w.mobile } });
      mark(new Set([w.key]));
      return `WhatsApp opened for ${w.team}. Press send there.`;
    }, 'WhatsApp opened, but the message could not be marked as sent.');
  const markAll = () =>
    attempt(async () => {
      const items = waiting.map((w) => ({ key: w.key, mobile: w.mobile }));
      // Batches of 500 keep each request well under the API's 200 KB limit.
      for (let i = 0; i < items.length; i += 500) await api(`${base}/whatsapp-sent-all`, { method: 'POST', json: { items: items.slice(i, i + 500) } });
      mark(new Set(items.map((x) => x.key)));
      return `${items.length} messages marked as sent.`;
    }, 'Could not save.');
  const retry = (keys: string[]) =>
    attempt(async () => {
      let n = 0;
      for (let i = 0; i < keys.length; i += 500)
        n += (await api<{ retried: number }>(`${base}/whatsapp-retry`, { method: 'POST', json: { keys: keys.slice(i, i + 500) } })).retried;
      await load();
      return `${n} message${n === 1 ? '' : 's'} will be tried again.`;
    }, 'Could not retry.');

  const autoRows = data.whatsapp.filter((w) => w.auto || w.status === 'failed');
  return (
    <>
      <h1>WhatsApp</h1>
      <p className="sub">
        Important updates go to each captain one by one. {a.paused ? <span className="badge b-bad">Messages paused in Settings</span> : null}
      </p>
      {note ? <div className="notice">{note}</div> : null}
      {err ? <div className="errors">{err}</div> : null}

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="row between">
          <h3>Automatic sending · WhatsApp Cloud API</h3>
          <button type="button" className="btn ghost small" aria-expanded={log} onClick={() => setLog(!log)}>
            {log ? 'Close log' : 'Delivery log'}
          </button>
        </div>
        <p>
          <span className={`badge ${a.on ? (a.paused ? 'b-warn' : 'b-ok') : 'b-warn'}`}>{a.on ? (a.paused ? 'Paused' : 'Ready') : 'Not set up'}</span>{' '}
          <span className="small muted">
            {a.on
              ? `${a.sentToday} of ${a.cap} sent in the last 24 hours · ${a.optedIn} of ${a.teams} captains opted in`
              : `Meta is not connected yet, so every message waits below for the Send button · ${a.optedIn} of ${a.teams} captains opted in`}
          </span>
        </p>
        <p className="small muted">
          Teams that register on the website agree to WhatsApp updates when they accept the rules; imported teams do not get automatic messages. Passwords are never sent on WhatsApp; login links go by email.
        </p>
        {log ? (
          <div className="tw" style={{ marginTop: 10 }}>
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Team</th>
                  <th>Type</th>
                  <th>Meta&apos;s answer</th>
                </tr>
              </thead>
              <tbody>
                {autoRows.slice(0, PAGE).map((w) => (
                  <tr key={w.key}>
                    <td className="small">{ist(w.at)}</td>
                    <td>{w.team}</td>
                    <td>
                      <span className="badge">{w.template}</span>
                    </td>
                    <td className="small">
                      {w.error ? (
                        <>
                          <span className="badge b-bad">Failed</span> {w.error}
                        </>
                      ) : (
                        <span className="badge b-ok">Accepted</span>
                      )}
                    </td>
                  </tr>
                ))}
                {!autoRows.length ? (
                  <tr>
                    <td colSpan={4} className="muted">
                      Nothing sent automatically yet.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <TemplatesCard
        tournamentId={tournamentId}
        news={a.news}
        onRemind={(msg, path, json) =>
          setAsk({
            msg,
            go: () =>
              void attempt(async () => {
                const r = await api<{ queued: number }>(path, { method: 'POST', json });
                await load();
                return `${r.queued} message(s) queued. They are listed below.`;
              }, 'Could not queue the reminder.'),
          })
        }
      />

      <h2>Captain messages</h2>
      <p className="small muted">
        <b>Send</b> opens WhatsApp with the message ready for that captain. Press send there, then come back. Use it for captains who did not opt in, or while
        automatic sending is not set up.
      </p>
      <div className="tabs">
        {TABS.map(([k, label]) => (
          <a
            key={k}
            href={`#${k}`}
            className={filter === k ? 'on' : ''}
            onClick={(e) => {
              e.preventDefault();
              setFilter(k);
              setLimit(PAGE);
            }}
          >
            {label} ({rows(k).length})
          </a>
        ))}
      </div>
      {filter === 'pending' && waiting.length ? (
        <div className="row" style={{ marginBottom: 10 }}>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => setAsk({ msg: `Mark all ${waiting.length} waiting messages as sent? Do this only if they were sent another way.`, go: () => void markAll() })}
          >
            Mark all as sent (sent another way)
          </button>
        </div>
      ) : null}
      {filter === 'failed' && failed.length && a.on ? (
        <div className="row" style={{ marginBottom: 10 }}>
          <button type="button" className="btn ghost small" onClick={() => void retry(failed.map((w) => w.key))}>
            Retry all {failed.length} automatically
          </button>
        </div>
      ) : null}
      {list.length ? (
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th>Team</th>
                <th>Captain</th>
                <th>Type</th>
                <th>Message</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.slice(0, limit).map((w) => (
                <tr key={w.key}>
                  <td>
                    {w.team}
                    <br />
                    <span className="small muted">{ist(w.at)}</span>
                  </td>
                  <td className="small">
                    {w.mobile} {w.optIn ? <span className="badge b-ok">opt-in</span> : null}
                  </td>
                  <td>
                    <span className="badge">{w.template}</span>
                  </td>
                  <td className="small" style={{ whiteSpace: 'pre-line', maxWidth: 380 }}>
                    {w.text}
                    {w.error ? <div className="bad">Not delivered: {w.error}</div> : null}
                  </td>
                  <td>
                    <span className={`badge ${w.status === 'sent' ? 'b-ok' : w.status === 'failed' ? 'b-bad' : 'b-warn'}`}>
                      {w.status === 'pending' ? 'to send' : w.status}
                    </span>
                    {w.status === 'pending' && w.optIn && a.on && !a.paused ? <div className="small muted">Goes out by itself</div> : null}
                  </td>
                  <td>
                    <div className="row">
                      <a className={`btn small ${w.sent ? 'ghost' : 'green'}`} target="_blank" rel="noopener noreferrer" href={link(w)} onClick={() => void opened(w)}>
                        {w.sent ? 'Resend' : 'Send'}
                      </a>
                      {w.status === 'failed' && a.on ? (
                        <button type="button" className="btn small ghost" onClick={() => void retry([w.key])}>
                          Retry automatically
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No messages here.</p>
      )}
      {list.length > limit ? (
        <button type="button" className="btn ghost small" style={{ marginTop: 10 }} onClick={() => setLimit(limit + PAGE)}>
          Show more ({list.length - limit} left)
        </button>
      ) : null}

      <h2>Emails</h2>
      <div className="card">
        <p style={{ margin: 0 }}>
          {data.email.sent} sent · {data.email.pending} waiting · {data.email.failed ? <span className="bad">{data.email.failed} failed</span> : '0 failed'}
        </p>
        {data.failed.length ? (
          <div className="tw" style={{ marginTop: 10 }}>
            <table>
              <thead>
                <tr>
                  <th>To</th>
                  <th>Email</th>
                  <th>Why</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {data.failed.map((f, i) => (
                  <tr key={i}>
                    <td>{f.to}</td>
                    <td>{f.template}</td>
                    <td className="small">{f.error}</td>
                    <td>{ist(f.at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
      {ask ? (
        <Ask
          msg={ask.msg}
          onNo={() => setAsk(null)}
          onYes={() => {
            const go = ask.go;
            setAsk(null);
            go();
          }}
        />
      ) : null}
    </>
  );
}

function TemplatesCard({ tournamentId, news, onRemind }: { tournamentId: string; news: number; onRemind: (msg: string, path: string, json?: unknown) => void }) {
  const [d, setD] = useState<Templates | null>(null);
  const [team, setTeam] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [c, setC] = useState<Competition | null>(null);
  useEffect(() => {
    api<Templates>(`/admin/tournaments/${tournamentId}/whatsapp-templates${team ? `?team=${encodeURIComponent(team)}` : ''}`).then(setD, (e) =>
      setErr(text(e, 'Could not load the templates.')),
    );
  }, [tournamentId, team]);
  useEffect(() => {
    api<Competition>(`/admin/tournaments/${tournamentId}/competition`).then(setC, () => undefined);
  }, [tournamentId]);
  if (!d) return err ? <div className="errors">{err}</div> : <p className="muted">Loading the templates…</p>;
  function announce(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name')).trim();
    onRemind(`Tell ${news} captain${news === 1 ? '' : 's'} that ${name} opens for registration? Only captains who ticked the news box get it.`, `/admin/tournaments/${tournamentId}/announce-next`, {
      name,
      opensOn: String(fd.get('opensOn')),
    });
  }
  const running = (c?.stages ?? []).filter((s) => s.status === 'published');
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="row between">
        <h3>Message templates · {d.templates.length}</h3>
        {d.teams.length ? (
          <label className="small row" style={{ gap: 6 }}>
            See messages for{' '}
            <select value={d.team?.id ?? ''} onChange={(e) => setTeam(e.target.value)}>
              {d.teams.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <p className="small muted">
        Create these in Meta (WhatsApp Manager → Message templates → Create template) with the same names, language English. The fixed words are approved once; the
        highlighted parts are filled in for each team. Below, each one is filled {d.team ? <>for <b>{d.team.name}</b></> : 'with sample values'}.{' '}
        {d.full
          ? 'Automatic sending uses these templates.'
          : 'Until they are approved in Meta, automatic sending uses the two basic templates; the Send button already uses these words.'}
      </p>
      <div className="row" style={{ margin: '6px 0 12px' }}>
        <button
          type="button"
          className="btn small ghost"
          disabled={!d.teams.length}
          onClick={() =>
            onRemind(
              `Remind all ${d.teams.length} approved teams that the tournament starts? This sends an email too.`,
              `/admin/tournaments/${tournamentId}/remind`,
            )
          }
        >
          Queue tournament reminder ({d.teams.length} teams)
        </button>
        {running.map((s) => (
          <button
            key={s.id}
            type="button"
            className="btn small ghost"
            onClick={() => onRemind(`Queue a reminder for the next match of every ${s.name} group?`, `/admin/stages/${s.id}/remind`)}
          >
            Queue match reminders · {s.name}
          </button>
        ))}
      </div>
      <details style={{ marginBottom: 12 }}>
        <summary>Announce the next tournament ({news} captain{news === 1 ? '' : 's'} asked for news)</summary>
        <form className="row" style={{ marginTop: 8, alignItems: 'flex-end' }} onSubmit={announce}>
          <label className="small" style={{ flex: '1 1 200px' }}>
            Name of the next tournament
            <input name="name" required minLength={3} maxLength={80} placeholder="Justice Cup Season 3" />
          </label>
          <label className="small">
            Registration opens
            <input name="opensOn" type="date" required />
          </label>
          <button className="btn small" disabled={!news}>
            Queue the news
          </button>
        </form>
        <p className="small muted" style={{ margin: '6px 0 0' }}>
          WhatsApp allows news like this only for people who asked for it, so it goes to captains who ticked &ldquo;tell me when the next tournament opens&rdquo;
          at registration. The form no longer asks this, so newly registered teams are not included.{d.full ? '' : ' Until the templates are approved in Meta, send it with the Send button below.'}
        </p>
      </details>
      <div className="wa-grid">
        {d.templates.map((t, i) => (
          <div key={t.name} className="wa-card">
            <div className="row between" style={{ gap: 6 }}>
              <code className="wa-name">
                {i + 1}. {t.name}
              </code>
              <span>
                <span className={`badge${t.category === 'Marketing' ? ' b-warn' : ''}`}>{t.category}</span>
              </span>
            </div>
            <div className="small muted wa-when">{t.when}</div>
            <div className="wa-phone">
              <div className="wa-bubble">
                {t.body.split(/(\{\{\d+\}\})/).map((part, k) => {
                  const v = /^\{\{(\d+)\}\}$/.exec(part);
                  return v ? (
                    <b key={k} className="wa-val">
                      {t.values[Number(v[1]) - 1]}
                    </b>
                  ) : (
                    part
                  );
                })}
                <div className="wa-foot">{d.footer}</div>
              </div>
              {t.button ? <div className="wa-btn">↗ {t.button}</div> : null}
            </div>
            <details className="small">
              <summary>Text for Meta</summary>
              <div className="muted" style={{ marginTop: 6 }}>
                Name <b>{t.name}</b> · Category <b>{t.category}</b> · Language <b>English</b>
              </div>
              <pre className="wa-raw">{t.body}</pre>
              <div className="muted">Samples: {t.values.map((v, k) => `{{${k + 1}}} ${v}`).join(' · ')}</div>
              <div className="muted" style={{ marginTop: 4 }}>
                Footer: {d.footer}
                {t.button ? ` · Button: Visit website · “${t.button}” · ${d.site}${t.path ?? ''}` : ''}
              </div>
              <div style={{ marginTop: 8 }}>
                <b>Backup wording</b> <span className="muted">(only if Meta rejects the one above)</span>
              </div>
              <pre className="wa-raw">{t.backup}</pre>
            </details>
          </div>
        ))}
      </div>
    </div>
  );
}
