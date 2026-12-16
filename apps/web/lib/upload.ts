import { api, ApiError } from './api';

export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp';
export const VIDEO_MAX_MB = 8;

/** Makes an image fit the box in the browser before it is uploaded (small files load fast on phones). */
export async function fitImage(file: File, maxW: number, maxH: number, keepSeeThrough: boolean): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new ApiError('Use a PNG, JPG or WEBP image.', 0);
  const bmp = await createImageBitmap(file).catch(() => {
    throw new ApiError('Could not read that image.', 0);
  });
  const k = Math.min(1, maxW / bmp.width, maxH / bmp.height);
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k));
  c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const png = keepSeeThrough && file.type !== 'image/jpeg';
  const out = await new Promise<Blob | null>((ok) => c.toBlob(ok, png ? 'image/png' : 'image/jpeg', 0.85));
  if (!out) throw new ApiError('Could not read that image.', 0);
  return out;
}

export interface Uploaded {
  id: string;
  kind: 'image' | 'video';
  url: string;
}
export function uploadMedia(tournamentId: string, file: Blob, name = 'file') {
  const fd = new FormData();
  fd.append('file', file, name);
  return api<Uploaded>(`/admin/tournaments/${tournamentId}/media`, { method: 'POST', body: fd });
}

/** An ad file: images are resized to 1280 pixels wide, videos go up as they are. */
export async function adFile(file: File): Promise<Blob> {
  if (file.type.startsWith('image/')) return fitImage(file, 1280, 1280, false);
  if (!/^video\/(mp4|webm)$/.test(file.type)) throw new ApiError('Use a PNG, JPG or WEBP image, or an MP4 or WEBM video.', 0);
  if (file.size > VIDEO_MAX_MB * 1024 * 1024)
    throw new ApiError(`The video is ${(file.size / 1048576).toFixed(1)} MB. Use one under ${VIDEO_MAX_MB} MB.`, 0);
  return file;
}
/** Result screenshots: small enough to keep one for every match, still easy to read. */
export async function uploadShot(matchId: string, file: File) {
  const fd = new FormData();
  fd.append('file', await fitImage(file, 1280, 1280, false), 'result.jpg');
  return api<{ id: string }>(`/admin/matches/${matchId}/screenshots`, { method: 'POST', body: fd });
}
/** A dashboard banner: wide enough for big screens. */
export const bannerFile = (file: File) => fitImage(file, 1920, 1080, false);
export const logoFile = (file: File) => fitImage(file, 320, 320, true);

const MAX_TEAM_LOGO = 100 * 1024;
/** A team logo, made small in the browser (256 pixels, under 100 KB), as a data: address. It is sent with the form. */
export async function teamLogo(file: File): Promise<string> {
  let out: Blob | undefined;
  for (const side of [256, 192, 128]) {
    out = await fitImage(file, side, side, true);
    if (out.size <= MAX_TEAM_LOGO) break;
  }
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => bad(new ApiError('Could not read that image.', 0));
    r.readAsDataURL(out!);
  });
}
/** The base64 part of a data: address, as the server wants it. */
export const logoData = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);
