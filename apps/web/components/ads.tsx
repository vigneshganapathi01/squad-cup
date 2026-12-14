'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

interface PublicAd {
  id: string;
  sponsor: string | null;
  message: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  linkUrl: string | null;
}

/** Sponsor ads from Admin → Ads (old site landing-page ad spot). */
export function Ads({ slug }: { slug: string }) {
  const [ads, setAds] = useState<PublicAd[]>([]);
  useEffect(() => {
    api<PublicAd[]>(`/tournaments/${slug}/ads`).then(setAds, () => setAds([]));
  }, [slug]);
  if (!ads.length) return null;
  return (
    <div className="grid g2" style={{ margin: '14px 0' }}>
      {ads.map((a) => {
        const body = (
          <>
            {a.mediaUrl && a.mediaType === 'video' ? (
              <video src={a.mediaUrl} autoPlay muted loop playsInline style={{ width: '100%', borderRadius: 6 }} />
            ) : a.mediaUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={a.mediaUrl} alt={a.sponsor ?? 'Sponsor'} style={{ width: '100%', borderRadius: 6 }} />
            ) : null}
            {a.sponsor ? <div className="small muted">Sponsored by {a.sponsor}</div> : null}
            {a.message ? <p style={{ margin: '4px 0 0' }}>{a.message}</p> : null}
          </>
        );
        return (
          <div key={a.id} className="card stage-ad">
            {a.linkUrl ? (
              <a href={a.linkUrl} target="_blank" rel="noopener noreferrer sponsored" style={{ textDecoration: 'none', color: 'inherit' }}>
                {body}
              </a>
            ) : (
              body
            )}
          </div>
        );
      })}
    </div>
  );
}
