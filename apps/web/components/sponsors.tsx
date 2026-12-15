import { mediaSrc } from '@/lib/api';
import type { TournamentInfo } from '@/lib/types';

type Sponsor = TournamentInfo['sponsors'][number];

/** Sponsor boxes of the "Organiser & sponsors" card; empty slots until the admin adds one (demo sponsorsHtml). */
export function SponsorSlots({ list }: { list: Sponsor[] }) {
  return (
    <div className="ov-sponsors">
      {list.length
        ? list.map((s) => {
            const inner = (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaSrc(s.logoUrl)} alt="" />
                <b>{s.name}</b>
              </>
            );
            return s.linkUrl ? (
              <a key={s.id} className="ov-slot ov-spon" href={s.linkUrl} target="_blank" rel="noopener noreferrer sponsored" title={`${s.name} (opens their website)`}>
                {inner}
              </a>
            ) : (
              <div key={s.id} className="ov-slot ov-spon">
                {inner}
              </div>
            );
          })
        : [1, 2, 3].map((i) => (
            <div key={i} className="ov-slot">
              Sponsor slot
            </div>
          ))}
    </div>
  );
}

/** The sponsors in one row, shown while the tournament runs (demo sponsorStrip). */
export function SponsorStrip({ list }: { list: Sponsor[] }) {
  if (!list.length) return null;
  return (
    <div className="card sp-strip">
      <span>Partners</span>
      {list.map((s) => {
        const inner = (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaSrc(s.logoUrl)} alt="" />
            {s.name}
          </>
        );
        return s.linkUrl ? (
          <a key={s.id} href={s.linkUrl} target="_blank" rel="noopener noreferrer sponsored">
            {inner}
          </a>
        ) : (
          <div key={s.id}>{inner}</div>
        );
      })}
    </div>
  );
}
