import { Listing } from '../types';

// The server stores up to 2 photos per listing; the first one is the cover.
export const imageFor = (l: Pick<Listing, 'images'>): string => l.images?.[0] ?? '';
