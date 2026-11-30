const FALLBACK_WAIT_SECONDS = 60;

type Triple = [number, number, number];

function parseNonNegativeInt(value: string): number | null {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed)) return null;
    return parsed;
}

function parseTripleSlots(header: string | null): Array<Triple | null> {
    if (header == null || header.trim() === '') return [];
    return header.split(',').map((entry) => {
        const parts = entry.trim().split(':');
        if (parts.length !== 3) return null;
        const numbers = parts.map((part) => parseNonNegativeInt(part));
        if (numbers.some((part) => part == null)) return null;
        return [numbers[0] as number, numbers[1] as number, numbers[2] as number];
    });
}

export function rateLimitWaitSeconds(headers: Headers, status: number): number {
    const retryAfter = headers.get('Retry-After');
    let wait = retryAfter == null ? 0 : (parseNonNegativeInt(retryAfter) ?? 0);

    const rulesHeader = headers.get('X-Rate-Limit-Rules');
    const rules =
        rulesHeader == null
            ? []
            : rulesHeader
                  .split(',')
                  .map((rule) => rule.trim())
                  .filter((rule) => rule.length > 0);

    for (const rule of rules) {
        const limits = parseTripleSlots(headers.get(`X-Rate-Limit-${rule}`));
        const states = parseTripleSlots(headers.get(`X-Rate-Limit-${rule}-State`));
        for (let i = 0; i < states.length; i++) {
            const state = states[i];
            if (state == null) continue;
            const [hits, , active] = state;
            if (active > 0) {
                wait = Math.max(wait, active);
                continue;
            }
            const limit = limits[i];
            if (limit == null) continue;
            const [maxHits, period] = limit;
            if (hits >= maxHits) wait = Math.max(wait, period);
        }
    }

    if (status === 429 && wait === 0) return FALLBACK_WAIT_SECONDS;
    return wait;
}
