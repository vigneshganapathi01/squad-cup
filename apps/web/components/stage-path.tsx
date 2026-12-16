'use client';
import Link from 'next/link';
import { Fragment } from 'react';
import { tournamentPlan } from '@/lib/look';
import { LANE } from '@/lib/competition';
import type { TournamentInfo } from '@/lib/types';
import { useCompetition } from './competition-views';
import { stageOf } from './bracket-views';

/** One card per stage of the bracket (demo overview "Tournament path"): the real plan (template or admin path) and each stage's state. */
export function StagePath({ t }: { t: TournamentInfo }) {
  const { c } = useCompetition(t.status === 'DRAFT' ? undefined : t.slug);
  const fallback = tournamentPlan(t.capacity, t.wildcardSlots).stages.map((ps) => ({
    ...ps,
    entering: ps.sizes.reduce((a, n) => a + n, 0),
    units: ps.sizes.length,
    kind: 'br' as const,
    path: undefined as string | undefined,
    entry: null as string | null,
    bestOf: null as number | null,
  }));
  const rows = c ? c.plan : fallback;
  const at = (i: number) => (c ? stageOf(c, i) : null);
  const firstOpen = rows.findIndex((_, i) => at(i)?.status !== 'done');
  return (
    <div className="ov-path">
      {rows.map((ps, i) => {
        const st = at(i);
        const badge =
          st?.status === 'done'
            ? ['Finished', 'b-ok']
            : st?.status === 'published'
              ? ['Live now', 'b-bad b-live']
              : i === firstOpen
                ? ['Up next', 'b-acc']
                : ['Coming soon', ''];
        const groups = ps.units ?? ps.sizes.length;
        return (
          <Fragment key={i}>
            {i ? <i className="ov-arrow" aria-hidden="true" /> : null}
            <Link className="ov-stage is-cur" href={st && c ? `/groups?stage=${c.stages.indexOf(st)}` : '/bracket'}>
              <span className="ov-step">{ps.final ? '🏆 Final' : ps.path && ps.path !== 'main' ? `${LANE[ps.path]} lane` : `Stage ${i + 1}`}</span>
              <b>{ps.name}</b>
              <span className="small muted">
                {ps.entering} teams ·{' '}
                {ps.kind === 'cs'
                  ? `ClashSquad, ${groups} pair${groups === 1 ? '' : 's'}`
                  : ps.final && groups === 1
                    ? '1 lobby'
                    : `${groups} group${groups === 1 ? '' : 's'}${ps.kind === 'paired' ? ' (paired lobbies)' : ''}`}
                {ps.entry === 'wc' ? ' · Wild Card entry' : ps.wcJoin ? ` · +${ps.wcJoin} Wild Cards` : ''}
              </span>
              <span className={`badge ${badge[1]}`}>{badge[0]}</span>
            </Link>
          </Fragment>
        );
      })}
    </div>
  );
}
