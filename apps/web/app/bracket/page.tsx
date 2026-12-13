'use client';
import { PublicPage } from '@/components/public-page';
import { StagePath } from '@/components/stage-path';

// Before the start there are no groups yet: the road to the Grand Final, stage by stage.
export default function BracketPage() {
  return (
    <PublicPage route="bracket">
      {(t) => (
        <>
          <div className="ov-head">
            <h2>Road to the Grand Final</h2>
          </div>
          <StagePath t={t} />
          <p className="muted">Groups and the full bracket appear here when the organiser publishes Stage 1.</p>
        </>
      )}
    </PublicPage>
  );
}
