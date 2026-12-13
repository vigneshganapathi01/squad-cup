'use client';
import { PublicPage } from '@/components/public-page';

// Demo app.js viewInfo(): points table and the default match-day / fair-play rules.
const POINTS = [12, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0];
const RULES_MATCH = [
  'Check in on My Team before every match',
  'Room ID and password appear 15 minutes before the start',
  'Join with your slot number. Late teams get 0 points',
  'No restart for disconnects',
  'Never share room details',
];
const RULES_FAIR = [
  'Only your 4 registered players may play',
  'No hacks, panels, emulators or teaming',
  'Complaints within 30 minutes, with a screenshot',
  "The organiser's decision is final",
];

function Info() {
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
            {RULES_MATCH.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
        <div className="card glass">
          <div className="eyebrow">Fair play</div>
          <ul className="ticks">
            {RULES_FAIR.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default function InfoPage() {
  return <PublicPage route="info">{() => <Info />}</PublicPage>;
}
