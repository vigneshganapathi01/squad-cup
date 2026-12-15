'use client';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError, mediaSrc } from '@/lib/api';
import { adFile, IMAGE_TYPES, logoFile, uploadMedia, VIDEO_MAX_MB } from '@/lib/upload';
import { Ask } from './ask';

// Admin → Ads & sponsors (demo viewAds + sponsorsCard).
const AD_MAX = 6;
const SP_MAX = 6;
const text = (x: unknown) => (x instanceof ApiError ? x.message : 'Something went wrong. Please try again.');

interface Ad {
  id: string;
  sponsor: string | null;
  message: string | null;
  mediaUrl: string | null;
  mediaType: 'image' | 'video' | null;
  linkUrl: string | null;
  isActive: boolean;
}
interface Sponsor {
  id: string;
  name: string;
  logoUrl: string | null;
  linkUrl: string | null;
  isActive: boolean;
}
type Draft = { blob: Blob; url: string; name: string; video: boolean };

/** The file picked in a form, made ready in the browser, with a preview. */
function useDraft(prepare: (f: File) => Promise<Blob>) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (draft) URL.revokeObjectURL(draft.url);
    },
    [draft],
  );
  async function pick(f: File | undefined) {
    setErr(null);
    if (!f) return setDraft(null);
    try {
      const blob = await prepare(f);
      setDraft({ blob, url: URL.createObjectURL(blob), name: f.name, video: blob.type.startsWith('video/') });
    } catch (e) {
      setDraft(null);
      setErr(text(e));
    }
  }
  return { draft, err, setErr, pick, clear: () => setDraft(null) };
}

function List<T extends { id: string; isActive: boolean }>({
  rows,
  kind,
  busy,
  act,
  children,
}: {
  rows: T[];
  kind: 'ad' | 'sponsor';
  busy: boolean;
  act: (id: string, change: { isActive?: boolean; move?: number } | 'delete') => void;
  children: (r: T) => [media: React.ReactNode, info: React.ReactNode];
}) {
  return rows.map((r, i) => {
    const [media, info] = children(r);
    return (
      <div key={r.id} className={`${kind === 'ad' ? 'ad-row' : 'sp-row'}${r.isActive ? '' : ' off'}`}>
        {media}
        <div className="ad-info">{info}</div>
        <div className="ad-acts">
          <button type="button" className="btn ghost small" disabled={busy} onClick={() => act(r.id, { isActive: !r.isActive })}>
            {r.isActive ? 'Hide' : 'Show'}
          </button>
          <button type="button" className="btn ghost small" disabled={busy || !i} aria-label="Move up" onClick={() => act(r.id, { move: -1 })}>
            ↑
          </button>
          <button type="button" className="btn ghost small" disabled={busy || i === rows.length - 1} aria-label="Move down" onClick={() => act(r.id, { move: 1 })}>
            ↓
          </button>
          <button type="button" className="btn ghost small" disabled={busy} onClick={() => act(r.id, 'delete')}>
            Delete
          </button>
        </div>
      </div>
    );
  });
}
const Shown = ({ on }: { on: boolean }) => <span className={`badge ${on ? 'b-ok' : ''}`}>{on ? 'Showing' : 'Hidden'}</span>;
const Out = ({ href }: { href: string }) => (
  <a className="small" href={href} target="_blank" rel="noopener noreferrer">
    {href}
  </a>
);

/** Loading, saving and the delete question, shared by the two lists. */
function useRows<T>(tournamentId: string, kind: 'ads' | 'sponsors') {
  const [rows, setRows] = useState<T[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<string | null>(null);
  const base = `/admin/tournaments/${tournamentId}/${kind}`;
  useEffect(() => {
    api<T[]>(base).then(setRows, (e) => setErr(text(e)));
  }, [base]);
  async function run(f: () => Promise<T[]>) {
    setBusy(true);
    setErr(null);
    try {
      setRows(await f());
      return true;
    } catch (e) {
      setErr(text(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const act = (id: string, c: { isActive?: boolean; move?: number } | 'delete') =>
    c === 'delete' ? setDel(id) : void run(() => api<T[]>(`/admin/${kind}/${id}`, { method: 'PATCH', json: c }));
  const ask = del ? (
    <Ask
      msg={kind === 'ads' ? 'Delete this ad? Its file is removed too.' : 'Delete this sponsor and the logo?'}
      onNo={() => setDel(null)}
      onYes={() => {
        const id = del;
        setDel(null);
        void run(() => api<T[]>(`/admin/${kind}/${id}`, { method: 'DELETE' }));
      }}
    />
  ) : null;
  return { rows, err, busy, run, act, ask, base };
}

export function AdminAds({ tournamentId }: { tournamentId: string }) {
  return (
    <>
      <h1>Ads &amp; sponsors</h1>
      <AdsPart tournamentId={tournamentId} />
      <SponsorsPart tournamentId={tournamentId} />
    </>
  );
}

function AdsPart({ tournamentId }: { tournamentId: string }) {
  const { rows, err, busy, run, act, ask, base } = useRows<Ad>(tournamentId, 'ads');
  const { draft, err: fileErr, setErr, pick, clear } = useDraft(adFile);
  const full = (rows?.length ?? 0) >= AD_MAX;
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const v = (k: string) => String(fd.get(k) ?? '').trim() || undefined;
    if (!draft) return setErr('Choose an image or video first.');
    const ok = await run(async () => {
      const m = await uploadMedia(tournamentId, draft.blob, draft.name);
      return api<Ad[]>(base, { method: 'POST', json: { mediaId: m.id, message: v('message'), linkUrl: v('link'), isActive: !!fd.get('active') } });
    });
    if (!ok) return;
    clear();
    form.reset();
  }
  return (
    <>
      <h2 className="sp-h">Ads</h2>
      <p className="sub">
        Images or videos with a message, shown on the Overview page. Up to {AD_MAX} ads; when there are several they take turns.
      </p>
      {err ? <div className="errors">{err}</div> : null}
      <div className="grid g2">
        <div className="card">
          <h3>New ad</h3>
          <form onSubmit={add}>
            <label>
              Image or video *
              <input type="file" accept={`${IMAGE_TYPES},video/mp4,video/webm`} disabled={full || busy} onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            <p className="small muted" style={{ margin: '4px 0 0' }}>
              Image: PNG, JPG or WEBP (resized to 1280 pixels wide). Video: MP4 or WEBM, up to {VIDEO_MAX_MB} MB; it plays muted on a loop.
            </p>
            {draft ? (
              <div className="ad-preview">
                {draft.video ? (
                  <video className="ad-thumb" src={draft.url} muted autoPlay loop playsInline />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="ad-thumb" src={draft.url} alt="" />
                )}
                <span className="small muted">{draft.name}</span>
              </div>
            ) : null}
            <label>
              Message
              <textarea name="message" rows={3} maxLength={160} placeholder="e.g. Season 2 registrations open on 1 Jan: ₹1,00,000 prize pool!" />
            </label>
            <label>
              Button link (optional)
              <input name="link" type="url" placeholder="https://…" pattern="https://.*" title="The link must start with https://" maxLength={255} />
            </label>
            <label className="check">
              <input type="checkbox" name="active" defaultChecked /> Show on the Overview page now
            </label>
            {fileErr ? <div className="errors">{fileErr}</div> : null}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" disabled={full || !draft || busy}>
                {busy ? 'Saving…' : 'Add ad'}
              </button>
              {full ? <span className="small muted">{AD_MAX} ads is the limit. Delete one first.</span> : null}
            </div>
          </form>
        </div>
        <div className="card">
          <h3>Ads · {rows?.length ?? '…'}</h3>
          {rows?.length ? (
            <List rows={rows} kind="ad" busy={busy} act={act}>
              {(a) => [
                a.mediaUrl && a.mediaType === 'video' ? (
                  <video key="m" className="ad-thumb" src={mediaSrc(a.mediaUrl)} muted autoPlay loop playsInline />
                ) : a.mediaUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key="m" className="ad-thumb" src={mediaSrc(a.mediaUrl)} alt="" />
                ) : (
                  <span key="m" className="ad-thumb bad">
                    Text only
                  </span>
                ),
                <>
                  <b>{a.mediaType === 'video' ? 'Video' : a.mediaUrl ? 'Image' : 'Message'}</b> <Shown on={a.isActive} />
                  <p>{a.message ?? <span className="muted">No message</span>}</p>
                  {a.linkUrl ? <Out href={a.linkUrl} /> : null}
                </>,
              ]}
            </List>
          ) : rows ? (
            <p className="muted">No ads yet. The Overview page shows the Free Fire trailer spot until you add one.</p>
          ) : (
            <p className="muted">Loading…</p>
          )}
        </div>
      </div>
      {ask}
    </>
  );
}

function SponsorsPart({ tournamentId }: { tournamentId: string }) {
  const { rows, err, busy, run, act, ask, base } = useRows<Sponsor>(tournamentId, 'sponsors');
  const { draft, err: fileErr, setErr, pick, clear } = useDraft(logoFile);
  const full = (rows?.length ?? 0) >= SP_MAX;
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    if (!draft) return setErr('Choose a logo first.');
    const ok = await run(async () => {
      const m = await uploadMedia(tournamentId, draft.blob, 'logo');
      return api<Sponsor[]>(base, {
        method: 'POST',
        json: {
          name: String(fd.get('name') ?? '').trim(),
          logoId: m.id,
          linkUrl: String(fd.get('link') ?? '').trim() || undefined,
          isActive: !!fd.get('active'),
        },
      });
    });
    if (!ok) return;
    clear();
    form.reset();
  }
  return (
    <>
      <h2 className="sp-h">Sponsors</h2>
      <p className="sub">Shown under “Organiser &amp; sponsors” on the Overview page, in this order. Up to {SP_MAX} sponsors.</p>
      {err ? <div className="errors">{err}</div> : null}
      <div className="grid g2">
        <div className="card">
          <h3>New sponsor</h3>
          <form onSubmit={add}>
            <label>
              Sponsor name *
              <input name="name" maxLength={40} required placeholder="e.g. Red Bull India" disabled={full} />
            </label>
            <label>
              Logo *
              <input type="file" accept={IMAGE_TYPES} disabled={full || busy} onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            <p className="small muted" style={{ margin: '4px 0 0' }}>
              PNG, JPG or WEBP. A PNG with a see-through background looks best. It is resized to fit 320 × 320 pixels.
            </p>
            {draft ? (
              <div className="ad-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="sp-thumb" src={draft.url} alt="" />
                <span className="small muted">{draft.name}</span>
              </div>
            ) : null}
            <label>
              Website link (optional)
              <input name="link" type="url" placeholder="https://…" pattern="https://.*" title="The link must start with https://" maxLength={255} disabled={full} />
            </label>
            <label className="check">
              <input type="checkbox" name="active" defaultChecked /> Show on the Overview page now
            </label>
            {fileErr ? <div className="errors">{fileErr}</div> : null}
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" disabled={full || !draft || busy}>
                {busy ? 'Saving…' : 'Add sponsor'}
              </button>
              {full ? <span className="small muted">{SP_MAX} sponsors is the limit. Delete one first.</span> : null}
            </div>
          </form>
        </div>
        <div className="card">
          <h3>Sponsors · {rows?.length ?? '…'}</h3>
          {rows?.length ? (
            <List rows={rows} kind="sponsor" busy={busy} act={act}>
              {(s) => [
                s.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key="m" className="sp-thumb" src={mediaSrc(s.logoUrl)} alt="" />
                ) : (
                  <span key="m" className="sp-thumb bad">
                    No logo
                  </span>
                ),
                <>
                  <b>{s.name}</b> <Shown on={s.isActive} />
                  {s.linkUrl ? (
                    <>
                      <br />
                      <Out href={s.linkUrl} />
                    </>
                  ) : null}
                </>,
              ]}
            </List>
          ) : rows ? (
            <p className="muted">No sponsors yet. The Overview shows empty “Sponsor slot” boxes until you add one.</p>
          ) : (
            <p className="muted">Loading…</p>
          )}
        </div>
      </div>
      {ask}
    </>
  );
}
