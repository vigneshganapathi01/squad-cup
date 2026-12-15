'use client';
import type { ReactNode } from 'react';

/** In-page "Are you sure?" box (demo .ask-pop), instead of the browser's confirm(). */
export function Ask({ msg, onYes, onNo, children }: { msg: string; onYes: () => void; onNo: () => void; children?: ReactNode }) {
  return (
    <div className="ask-pop" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onNo()}>
      <div className="card">
        <p>{msg}</p>
        {children}
        <div className="row">
          <button type="button" className="btn ghost" onClick={onNo}>
            Cancel
          </button>
          <button type="button" className="btn" onClick={onYes} autoFocus>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}

