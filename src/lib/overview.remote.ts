import { query } from '$app/server';
import { metrics } from '@opentelemetry/api';
import { loadOverview, loadOverviewSubrows } from './overviewData.server';
import { overviewInputSchema, overviewSubrowsInputSchema } from './overviewPage';

const overviewViews = metrics.getMeter('poe-charts').createCounter('poe_charts.overview.views', {
	description: 'Successful market overview queries'
});

export const getOverview = query(overviewInputSchema, async (input) => {
	const data = await loadOverview(input);
	overviewViews.add(1, { realm: data.realm, league: data.league });
	return data;
});

export const getOverviewSubrows = query(overviewSubrowsInputSchema, loadOverviewSubrows);
