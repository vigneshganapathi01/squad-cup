'use client';
import { useState } from 'react';
import { api, ApiError, mediaSrc } from '@/lib/api';
import { bannerFile, IMAGE_TYPES, uploadMedia } from '@/lib/upload';
import { useAuthed } from '@/lib/use-session';
import { Ask } from './ask';

interface Person {
  id: string;
  code: string | null;
  name: string;
  email: string;
  isSuper: boolean;
  bannerUrl: string | null;
}
interface Banners {
  everyone: string | null;
  people: Person[];
}

/** Admin → Dashboard banner (super admin only): the picture at the top of the dashboard, for everyone or for one person. */
export function AdminBanner({ tournamentId, onSaved }: { tournamentId: string; onSaved: () => void }) {
  const path = `/admin/tournaments/${tournamentId}/banners`;
  const { data, setData, state, error } = useAuthed<Banners>(path);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [ask, setAsk] = useState<{ userId: string | null; name: string } | null>(null);

  async function save(userId: string | null, name: string, file: File | null) {
    setBusy(true);
    setMsg(null);
    try {
      const mediaId = file ? (await uploadMedia(tournamentId, await bannerFile(file), 'banner')).id : null;
      setData(await api<Banners>(path, { method: 'PUT', json: { userId, mediaId } }));
      setMsg({ ok: true, text: file ? `Banner saved for ${name}.` : `Banner removed for ${name}.` });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : 'Something went wrong.' });
    } finally {
      setBusy(false);
    }
  }

  if (state === 'error') return <div className="errors">{error}</div>;
  if (!data) return <p className="muted">Loading…</p>;

  const buttons = (userId: string | null, name: string, has: boolean) => (
    <div className="row">
      <label className={`btn small${busy ? ' off' : ''}`}>
        {has ? 'Change image' : 'Upload image'}
        <input
          type="file"
          accept={IMAGE_TYPES}
          disabled={busy}
          aria-label={`Banner image for ${name}`}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void save(userId, name, f);
          }}
        />
      </label>
      {has ? (
        <button type="button" className="btn small ghost" disabled={busy} onClick={() => setAsk({ userId, name })}>
          Remove
        </button>
      ) : null}
    </div>
  );

  return (
    <>
      <h1>Dashboard banner</h1>
      <p className="sub">The picture at the top of the admin dashboard. Use a wide image, about 1600 × 300 pixels (PNG, JPG or WEBP). Keep the left side simple, because the text sits there.</p>
      {msg ? (
        <div className={msg.ok ? 'notice' : 'errors'} role="status">
          {msg.text}
        </div>
      ) : null}
      <div className="card bn-card">
        <h3>All admins</h3>
        <p className="small muted">Shown to the super admin and every admin. Anyone with their own banner below keeps it.</p>
        <Preview url={data.everyone} none="Standard picture" />
        {buttons(null, 'all admins', !!data.everyone)}
      </div>
      <div className="card bn-card">
        <h3>One person</h3>
        <p className="small muted">A banner here is shown only to that person.</p>
        {data.people.map((u) => (
          <div className="bn-row" key={u.id}>
            <div className="bn-who">
              <b>{u.name}</b> <span className={`badge ${u.isSuper ? 'b-acc' : 'b-ok'}`}>{u.isSuper ? 'Super admin' : 'Admin'}</span>
              <div className="small muted">
                {u.code ? `${u.code} · ` : ''}
                {u.email}
              </div>
            </div>
            <Preview url={u.bannerUrl} none="Same as all admins" />
            {buttons(u.id, u.name, !!u.bannerUrl)}
          </div>
        ))}
      </div>
      {ask ? (
        <Ask
          msg={`Remove the banner for ${ask.name}? ${ask.userId ? 'They will see the same banner as all admins.' : 'The standard picture comes back.'}`}
          onNo={() => setAsk(null)}
          onYes={() => {
            setAsk(null);
            void save(ask.userId, ask.name, null);
          }}
        />
      ) : null}
    </>
  );
}

function Preview({ url, none }: { url: string | null; none: string }) {
  return (
    <div className="bn-prev">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={mediaSrc(url)} alt="Banner" /> : <span>{none}</span>}
    </div>
  );
}
