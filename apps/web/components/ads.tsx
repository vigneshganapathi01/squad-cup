'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { api, mediaSrc } from '@/lib/api';

interface PublicAd {
  id: string;
  sponsor: string | null;
  message: string | null;
  mediaUrl: string | null;
  mediaType: string | null;
  linkUrl: string | null;
}

/** Banner with the ads from Admin → Ads & sponsors, one at a time (demo adsBanner: they change every 7 seconds). */
export function Ads({ slug, fallback = null, className = '' }: { slug: string; fallback?: ReactNode; className?: string }) {
  const [ads, setAds] = useState<PublicAd[] | null>(null);
  const [at, setAt] = useState(0);
  const [hold, setHold] = useState(false);
  useEffect(() => {
    api<PublicAd[]>(`/tournaments/${slug}/ads`).then(setAds, () => setAds([]));
  }, [slug]);
  const n = ads?.length ?? 0;
  useEffect(() => {
    if (n < 2 || hold) return;
    const id = setInterval(() => setAt((x) => (x + 1) % n), 7000);
    return () => clearInterval(id);
  }, [n, hold]);
  if (!ads) return null;
  if (!n) return fallback;
  return (
    <section className={`ads ${className}`} aria-label="Announcements" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <span className="ov-ad-tag">Ad</span>
      {ads.map((a, i) => (
        <div key={a.id} className={`ad-slide${i === at ? ' on' : ''}`} aria-hidden={i !== at}>
          {a.mediaUrl && a.mediaType === 'video' ? (
            <video className="ad-media" src={mediaSrc(a.mediaUrl)} muted autoPlay loop playsInline preload="metadata" aria-label="Ad video" />
          ) : a.mediaUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="ad-media" src={mediaSrc(a.mediaUrl)} alt={a.message ?? a.sponsor ?? 'Ad'} />
          ) : null}
          {a.message || a.linkUrl ? (
            <div className="ad-cap">
              {a.message ? <p>{a.message}</p> : null}
              {a.linkUrl ? (
                <a className="btn small" href={a.linkUrl} target="_blank" rel="noopener noreferrer sponsored" tabIndex={i === at ? 0 : -1}>
                  Learn more
                </a>
              ) : null}
            </div>
          ) : null}
        </div>
      ))}
      {n > 1 ? (
        <div className="ad-dots">
          {ads.map((a, i) => (
            <button key={a.id} type="button" className={i === at ? 'on' : ''} aria-label={`Show ad ${i + 1}`} onClick={() => setAt(i)} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
