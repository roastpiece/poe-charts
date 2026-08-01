import { json } from '@sveltejs/kit';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { RequestHandler } from './$types';

const MARKETS_PATH = path.resolve('static/markets');

const isDirectory = async (targetPath: string): Promise<boolean> => {
	try {
		const stat = await fs.stat(targetPath);
		return stat.isDirectory();
	} catch {
		return false;
	}
};

export const GET: RequestHandler = async ({ url }) => {
	const entries = await fs.readdir(MARKETS_PATH, { withFileTypes: true });
	const leagues = entries
		.filter((entry) => entry.isDirectory())
		.map((entry) => entry.name)
		.sort((a, b) => a.localeCompare(b));

	const requestedLeague = url.searchParams.get('league') ?? 'Standard';
	const activeLeague = leagues.includes(requestedLeague)
		? requestedLeague
		: leagues.includes('Standard')
			? 'Standard'
			: (leagues[0] ?? '');

	if (!activeLeague) {
		return json({ leagues: [], league: '', marketFiles: [] });
	}

	const leaguePath = path.resolve(MARKETS_PATH, activeLeague);
	const validLeaguePath = path.relative(MARKETS_PATH, leaguePath);
	if (validLeaguePath.startsWith('..') || path.isAbsolute(validLeaguePath) || !(await isDirectory(leaguePath))) {
		return json({ error: 'Invalid league.' }, { status: 400 });
	}

	const marketEntries = await fs.readdir(leaguePath, { withFileTypes: true });
	const marketFiles = marketEntries
		.filter((entry) => entry.isFile())
		.map((entry) => entry.name)
		.sort((a, b) => a.localeCompare(b));

	return json({
		leagues,
		league: activeLeague,
		marketFiles
	});
};
