import Link from 'next/link';
import { Fragment } from 'react';
import { tournamentPlan } from '@/lib/look';
import type { TournamentInfo } from '@/lib/types';

/** One card per stage of the bracket (demo overview "Tournament path"); nothing has started yet. */
export function StagePath({ t }: { t: TournamentInfo }) {
  const { stages } = tournamentPlan(t.capacity, t.wildcardSlots);
  return (
    <div className="ov-path">
      {stages.map((ps, i) => (
        <Fragment key={i}>
          {i ? <i className="ov-arrow" aria-hidden="true" /> : null}
          <Link className="ov-stage is-cur" href="/bracket">
            <span className="ov-step">{ps.final ? '🏆 Final' : `Stage ${i + 1}`}</span>
            <b>{ps.name}</b>
            <span className="small muted">
              {ps.sizes.reduce((a, n) => a + n, 0)} teams · {ps.final ? '1 lobby' : `${ps.sizes.length} groups`}
              {ps.wcJoin ? ` · +${ps.wcJoin} Wild Cards` : ''}
            </span>
            <span className={`badge ${i === 0 ? 'b-acc' : ''}`}>{i === 0 ? 'Up next' : 'Coming soon'}</span>
          </Link>
        </Fragment>
      ))}
    </div>
  );
}
