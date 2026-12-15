'use client';
import Link from 'next/link';
import { PublicPage } from '@/components/public-page';
import { Ads } from '@/components/ads';
import { useCompetition } from '@/components/competition-views';
import { OverviewLive } from '@/components/overview-live';
import { SponsorSlots } from '@/components/sponsors';
import { StagePath } from '@/components/stage-path';
import { fmtDate, fmtTime } from '@/lib/look';
import type { TournamentInfo } from '@/lib/types';

// Copy from the demo site's ui.js (the "about" text and the trailer spot).
const ABOUT =
  'A community esports organiser running Free Fire tournaments for Indian squads: fair rooms, published points tables and quick payouts. Room IDs and passwords go out on WhatsApp before each match.';
const AD = {
  eyebrow: 'Garena Free Fire',
  title: 'New season is live',
  sub: 'Watch the latest official Free Fire trailer.',
  cta: 'Watch trailer',
  href: 'https://www.youtube.com/watch?v=Jq2aIyjWWlQ',
};

/** Shown in the ad spot until the admin adds an ad. */
const TrailerAd = () => (
  <a className="ov-ad" href={AD.href} target="_blank" rel="noopener noreferrer" aria-label={`${AD.title}: ${AD.cta} (opens YouTube)`}>
    <span className="ov-ad-tag">Ad</span>
    <span className="ov-ad-in">
      <span className="ov-ad-eb">{AD.eyebrow}</span>
      <span className="ov-ad-t">{AD.title}</span>
      <span className="ov-ad-s">{AD.sub}</span>
      <span className="btn small ov-ad-cta">{AD.cta} ↗</span>
    </span>
  </a>
);

function Overview({ t }: { t: TournamentInfo }) {
  const { c } = useCompetition(t.started ? t.slug : undefined);
  if (c?.stages.length) return <OverviewLive t={t} c={c} />;
  return t.started ? <p className="muted">Loading…</p> : <BeforeStart t={t} />;
}

function BeforeStart({ t }: { t: TournamentInfo }) {
  const org = t.organiser || 'Organiser';
  const facts: Array<[string, string]> = [
    ['Game', `${t.game.name} · Squad (${t.game.teamSize} players)`],
    ['Teams', `${t.capacity} slots`],
    ['Entry', 'Free'],
    ['Prize pool', t.prizePool || 'Free entry'],
    ['Registration closes', fmtDate(t.regClosesAt) || '—'],
    ['Starts', t.startsAt ? `${fmtDate(t.startsAt)} · ${fmtTime(t.startsAt)} IST` : '—'],
  ];
  const pct = t.capacity ? Math.min(100, (t.slotsFilled / t.capacity) * 100) : 0;
  return (
    <>
      <div className="ov-head">
        <h2>Tournament path</h2>
        <Link className="ov-more" href="/bracket">
          Full bracket →
        </Link>
      </div>
      <StagePath t={t} />
      <div className="grid ov">
        <div>
          <div className="ov-pre">
            <div className="ov-row">
              <div className="ov-left">
                <section className="card ov-card">
                  <h3 className="ov-h">Tournament overview</h3>
                  <p className="ov-lead">
                    {t.name} is a free-to-enter {t.game.name} squad tournament. Register your team of four, play the group stages and fight
                    through to the final.
                  </p>
                  <dl className="ov-facts">
                    {facts.map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                <section className="card ov-rules">
                  <div className="ov-rules-h">
                    <span className="ov-rules-t">
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm4 18H6V4h7v5h5zM8 12h8v2H8zm0 4h8v2H8zm0-8h3v2H8z" />
                      </svg>
                      Rules &amp; Regulations
                    </span>
                    <span className="ov-rules-k">Standard regulations</span>
                  </div>
                  <div className="ov-rules-b">
                    <p>
                      The official rulebook has been published for this tournament. Review the code of conduct, tiebreakers, device and fair-play
                      rules, and the point system:
                    </p>
                    <a className="btn ghost ov-rules-btn" href="/docs/rulebook.html" target="_blank" rel="noopener">
                      Access official rulebook{' '}
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M14 3h7v7h-2V6.4l-9.3 9.3-1.4-1.4L17.6 5H14zM5 5h6v2H5v12h12v-6h2v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
                      </svg>
                    </a>
                  </div>
                </section>
              </div>
              <section className="card ov-card ov-org">
                <h3 className="ov-h">Organiser &amp; sponsors</h3>
                <div className="ov-org-main">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/art/dj-esports.webp" alt="" />
                  <div>
                    <span>Organised by</span>
                    <b>{org}</b>
                  </div>
                </div>
                <div className="ov-sub">Sponsors</div>
                <SponsorSlots list={t.sponsors} />
                <p className="ov-note">Sponsor this tournament: contact the organiser.</p>
              </section>
            </div>
            <section className="card ov-card ov-about">
              <h3 className="ov-h">About {org}</h3>
              <div className="ov-about-in">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/art/dj-esports.webp" alt="" />
                <p>{ABOUT}</p>
              </div>
              <div className="ov-tags">
                <span>{t.game.name}</span>
                <span>India</span>
                <span>Squad tournaments</span>
                <span>Community</span>
              </div>
            </section>
            <Ads slug={t.slug} className="in-ov" fallback={<TrailerAd />} />
          </div>
          <div className="ov-head">
            <h2>Matches</h2>
          </div>
          <p className="muted">The schedule appears when groups are published.</p>
          <div className="ov-head">
            <h2>Get ready</h2>
          </div>
          <div className="grid g2">
            <div className="card glass">
              <div className="eyebrow">Slots</div>
              <div className="prize" style={{ fontSize: 30 }}>
                {t.slotsFilled}
                <span className="muted" style={{ fontSize: 16 }}>
                  {' '}
                  / {t.capacity}
                </span>
              </div>
              <div className="bar" style={{ margin: '10px 0' }}>
                <i style={{ width: `${pct}%` }} />
              </div>
              {t.regOpen ? (
                <Link className="btn" href="/register">
                  Register your team
                </Link>
              ) : null}
            </div>
          </div>
        </div>
        <div />
      </div>
    </>
  );
}

export default function HomePage() {
  return <PublicPage route="overview">{(t) => <Overview t={t} />}</PublicPage>;
}
