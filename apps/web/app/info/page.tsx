'use client';
import { useCompetition } from '@/components/competition-views';
import { PublicPage } from '@/components/public-page';
import { RULES_FAIR, RULES_MATCH } from '@/lib/rules';
import type { TournamentInfo } from '@/lib/types';

// Demo app.js viewInfo(): points table the admin's match-day and fair-play rules (Settings), and Champion Rush.
const POINTS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0];

function Info({ t }: { t: TournamentInfo }) {
  const { c } = useCompetition(t.slug);
  return (
    <div className="grid g2">
      <div className="card glass">
        <div className="eyebrow">Scoring</div>
        <h2 style={{ margin: '4px 0 12px' }}>Points per match</h2>
        <div className="ptsgrid">
          {POINTS.map((p, i) => (
            <div key={i} className={i === 0 ? 'boo' : ''}>
              <span>#{i + 1}</span>
              <b>{p}</b>
            </div>
          ))}
          <div className="kill">
            <span>Each kill</span>
            <b>+1</b>
          </div>
        </div>
        <p className="small muted">
          Example: 2nd place with 7 kills = 9 + 7 = <b style={{ color: 'var(--ink)' }}>16 points</b>.
        </p>
        <h3 style={{ marginTop: 14 }}>Equal points?</h3>
        <p className="small muted">More Booyahs, then more position points, then more kills, then the better position in the last match.</p>
      </div>
      <div className="grid">
        <div className="card glass">
          <div className="eyebrow">Match day</div>
          <ul className="ticks">
            {(t.rulesMatch.length ? t.rulesMatch : RULES_MATCH).map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
        <div className="card glass">
          <div className="eyebrow">Fair play</div>
          <ul className="ticks">
            {(t.rulesFair.length ? t.rulesFair : RULES_FAIR).map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
        {c?.format.finalMode === 'rush' ? (
          <div className="card glass">
            <div className="eyebrow">Grand Final · Champion Rush</div>
            <p className="small muted" style={{ margin: '8px 0 0' }}>
              A team that reaches <b style={{ color: 'var(--ink)' }}>{c.format.rushTarget} points</b> is on match point. The first team on match point to win a
              Booyah is the champion. If nobody does by the last match, the team with the most points wins.
            </p>
          </div>
        ) : null}
        {t.rules ? (
          <div className="card glass">
            <div className="eyebrow">More rules</div>
            <p style={{ margin: '8px 0 0', whiteSpace: 'pre-line' }}>{t.rules}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function InfoPage() {
  return <PublicPage route="info">{(t) => <Info t={t} />}</PublicPage>;
}
