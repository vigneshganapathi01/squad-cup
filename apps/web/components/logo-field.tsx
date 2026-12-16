'use client';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { IMAGE_TYPES, teamLogo } from '@/lib/upload';

/** Team logo picker with a preview. Gives back the small image as a data: address. */
export function LogoField({ value, onPick, disabled }: { value: string | null; onPick: (dataUrl: string) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      onPick(await teamLogo(file));
    } catch (e) {
      input.value = ''; // so the same file can be chosen again
      setErr(e instanceof ApiError ? e.message : 'Could not read that image.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="logo-field">
      {value ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="set-logo" src={value} alt="Your team logo" />
      ) : (
        <span className="set-logo none" aria-hidden="true">
          Logo
        </span>
      )}
      <div>
        <input
          id="teamLogo"
          type="file"
          accept={IMAGE_TYPES}
          aria-label="Team logo"
          aria-required="true"
          aria-describedby="teamLogoHelp"
          disabled={disabled || busy}
          onChange={(e) => void pick(e.target)}
        />
        <p id="teamLogoHelp" className="small muted" style={{ margin: '4px 0 0' }} aria-live="polite">
          {busy ? 'Reading the picture…' : value ? 'Logo added. Choose another file to change it.' : 'PNG, JPG or WEBP. A square picture looks best.'}
        </p>
        {err ? (
          <p className="small" role="alert" style={{ margin: '4px 0 0', color: 'var(--bad)' }}>
            {err}
          </p>
        ) : null}
      </div>
    </div>
  );
}
