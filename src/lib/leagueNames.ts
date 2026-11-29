export const isPrivateLeague = (league: string): boolean => league.includes('(PL');

export const isHardcoreLeague = (league: string): boolean => /^HC\b/i.test(league) || /\bHardcore\b/i.test(league);

export const isStandardLeague = (league: string): boolean => league.toLowerCase() === 'standard';
