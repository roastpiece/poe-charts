export const REALMS = ['pc', 'poe2'] as const;

export type Realm = (typeof REALMS)[number];

export const REALM_LABELS: Record<Realm, string> = {
	pc: 'PoE1 PC',
	poe2: 'PoE2'
};

export const isRealm = (value: string): value is Realm => value === 'pc' || value === 'poe2';

/** Missing or unknown values stay on PoE1 PC, which is the feed with no realm segment. */
export const parseRealm = (value: string | null | undefined): Realm => (value === 'poe2' ? 'poe2' : 'pc');
