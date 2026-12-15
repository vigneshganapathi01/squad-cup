'use client';
import { useEffect, useState } from 'react';
import { privateImage } from '@/lib/api';

/** A private screenshot (complaint or match result), loaded with the staff login. Click it to enlarge. */
export function PrivateShot({ path, alt }: { path: string; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const [big, setBig] = useState(false);
  useEffect(() => {
    let url: string | null = null;
    let gone = false;
    privateImage(path).then(
      (u) => {
        if (gone) return URL.revokeObjectURL(u);
        url = u;
        setSrc(u);
      },
      () => setBad(true),
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path]);
  if (!src) return <div className="noshot">{bad ? 'Could not load the screenshot' : 'Loading…'}</div>;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} title="Click to enlarge" onClick={() => setBig(true)} />
      {big ? (
        <div className="ask-pop" role="dialog" aria-modal="true" aria-label="Screenshot" onClick={() => setBig(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" style={{ width: 'auto', height: 'auto', maxWidth: '94vw', maxHeight: '90vh', objectFit: 'contain' }} />
        </div>
      ) : null}
    </>
  );
}

/** The result screenshots of a match. */
export function MatchShots({ matchId, shots, onDrop }: { matchId: string; shots: string[]; onDrop?: (id: string) => void }) {
  if (!shots.length) return null;
  return (
    <div className="m-shots">
      {shots.map((id, i) => (
        <div key={id} className="cmp-shot">
          <PrivateShot path={`/admin/matches/${matchId}/screenshots/${id}`} alt={`Result screenshot ${i + 1}`} />
          {onDrop ? (
            <button type="button" className="btn ghost small" onClick={() => onDrop(id)}>
              Delete
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
