'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { mediaSrc } from '@/lib/api';
import { RAIL_ICON } from '@/lib/icons';
import type { TournamentInfo } from '@/lib/types';

// Display only: the parts of the V3 design (ui-work branch, demo/ui.js) that need markup or a script. No data or actions change here.

/** Phone header: logo, tournament name and its state. */
export function PhoneBar({ t }: { t: TournamentInfo | null | undefined }) {
  const [label, cls] = !t
    ? ['', '']
    : t.status === 'FINISHED'
      ? ['Finished', 'ok']
      : t.started
        ? ['In progress', 'live']
        : t.regOpen
          ? ['Registration open', 'ok']
          : ['Registration closed', ''];
  return (
    <Link className="m-bar" href="/" aria-label="Justice Arena, overview">
      <span className="m-logo">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={t?.logoUrl ? mediaSrc(t.logoUrl) : '/art/justice-arena-icon.png'} alt="" />
      </span>
      <span className="m-t">
        <b>Justice Arena</b>
        <span className={cls}>{label}</span>
      </span>
    </Link>
  );
}

export interface SheetLink {
  key: string;
  href: string;
  label: string;
}

/** Phone bottom bar: "More" opens a sheet with the sections that don't fit. */
export function MoreButton({ on, open, onToggle }: { on: boolean; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`rail-more${on ? ' on' : ''}`} aria-haspopup="true" aria-expanded={open} onClick={onToggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="5" cy="12" r="2.2" />
        <circle cx="12" cy="12" r="2.2" />
        <circle cx="19" cy="12" r="2.2" />
      </svg>
      <span className="rail-lbl">More</span>
    </button>
  );
}

export function MoreSheet({ links, current, open, onClose }: { links: SheetLink[]; current: string; open: boolean; onClose: () => void }) {
  useEffect(() => {
    document.documentElement.classList.toggle('m-more', open);
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open, onClose]);
  return (
    <>
      <div className="m-dim" onClick={onClose} />
      {/* inert: the closed sheet is only moved out of view, so keep it away from the keyboard too */}
      <nav className="m-sheet" aria-label="More sections" inert={!open}>
        <h4>More</h4>
        {links.map((l) => (
          <Link key={l.key} href={l.href} className={l.key === current ? 'on' : undefined} onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={RAIL_ICON[l.key]} />
            </svg>
            <span className="rail-lbl">{l.label}</span>
          </Link>
        ))}
      </nav>
    </>
  );
}

/**
 * One green button per screen (data-main) and cyan for the rest; small symbol and delete buttons stay quiet (data-quiet).
 * A page's own action comes first (Sign in, Save settings), then the header button. Attributes, not classes, so React never removes them.
 */
export function useMainButton() {
  useEffect(() => {
    const app = document.getElementById('app');
    if (!app) return;
    let raf = 0;
    const pick = () => {
      const all = [...app.querySelectorAll<HTMLElement>('.btn')].filter((b) => b.offsetParent || b.getClientRects().length);
      const fill = all.filter((b) => !b.matches('.ghost,.red') && !b.closest('td'));
      const popup = fill.filter((b) => b.closest('[role="dialog"]'));
      const main =
        popup.find((b) => !b.matches('.small')) ??
        fill.find((b) => !b.matches('.small') && !b.closest('.th')) ??
        fill.find((b) => b.closest('.th')) ??
        fill.find((b) => b.matches('button') && !b.matches('.ov-ad-cta'));
      app.querySelectorAll('[data-main]').forEach((b) => b !== main && b.removeAttribute('data-main'));
      main?.setAttribute('data-main', '');
      for (const b of all) {
        const text = b.textContent?.trim() ?? '';
        b.toggleAttribute('data-quiet', b !== main && (text.length < 2 || /^(delete|remove|reject|reset)\b/i.test(text)));
      }
    };
    const run = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(pick);
    };
    const seen = new MutationObserver(run);
    seen.observe(app, { childList: true, subtree: true });
    window.addEventListener('resize', run);
    run();
    return () => {
      seen.disconnect();
      window.removeEventListener('resize', run);
      cancelAnimationFrame(raf);
    };
  }, []);
}

/** Admin sidebar height = the frame's inner height, kept in --side-h for app.css. */
export function useSideHeight(path: string) {
  useEffect(() => {
    const set = () => {
      const m = document.getElementById('app');
      if (!m) return;
      const cs = getComputedStyle(m);
      const h = m.clientHeight - parseFloat(cs.paddingTop) - Math.min(parseFloat(cs.paddingBottom), 18);
      if (h > 200) document.documentElement.style.setProperty('--side-h', `${h}px`);
    };
    set();
    window.addEventListener('resize', set);
    return () => window.removeEventListener('resize', set);
  }, [path]);
}

/** On desktop the page scrolls inside the frame (main#app), on phones the window does. */
export function scrollTop() {
  window.scrollTo(0, 0);
  document.getElementById('app')?.scrollTo(0, 0);
}
