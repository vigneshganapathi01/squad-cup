/** Public address of an uploaded file (site.controller.ts serves it). */
export const mediaPath = (id: string | null | undefined) => (id ? `/media/${id}` : null);
