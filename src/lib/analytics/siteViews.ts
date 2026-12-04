import trackerUrl from '../../../vendor/matomo/site-view-6.0.0.js?url';
import type { Realm } from '#lib/common/realm.ts';
import { browserAnalyticsOptedOut, SITE_VIEW_ENDPOINT } from './preferences';

// These IDs are local to the browser tracker. The proxy maps the two values to its configured IDs.
type ViewDimensions = { dimension1: Realm; dimension2: string };
type TrackerCommand = [string, ...(string | ViewDimensions | ((request: string) => string))[]];
type Queue = { push: (command: TrackerCommand) => void };

let tracker: Promise<Queue> | undefined;

function loadTracker(): Promise<Queue> {
	return (tracker ??= new Promise((resolve, reject) => {
		const analyticsWindow = window as Window & { _paq?: Queue };
		const commands: TrackerCommand[] = [
			['disableCookies'],
			['disableBrowserFeatureDetection'],
			['disablePerformanceTracking'],
			['setTrackerUrl', new URL(SITE_VIEW_ENDPOINT, location.origin).href],
			['setSiteId', '1'],
			['setRequestMethod', 'POST'],
			['disableQueueRequest'],
			['setCustomRequestProcessing', (request: string) => {
				if (browserAnalyticsOptedOut()) return '';
				const params = new URLSearchParams(request);
				const url = params.get('url');
				if (!url) return '';
				return new URLSearchParams({
					url,
					realm: params.get('dimension1') ?? '',
					league: params.get('dimension2') ?? ''
				}).toString();
			}]
		];

		analyticsWindow._paq = commands;

		const script = document.createElement('script');
		script.src = trackerUrl;
		script.onload = () => {
			if (analyticsWindow._paq) resolve(analyticsWindow._paq);
			else reject();
		};
		script.onerror = reject;
		document.head.append(script);
	}));
}

type ViewContext = { realm: Realm; league: string };
type PageView = ViewContext & ({ path: '/' } | { path: '/chart'; base: string; quote: string });

export function trackPageView(enabled: boolean, view: PageView): void {
	if (!enabled || browserAnalyticsOptedOut()) return;

	const url = new URL(view.path, location.origin);
	if (view.path === '/chart') {
		url.search = new URLSearchParams({ base: view.base, quote: view.quote }).toString();
	}
	const dimensions = { dimension1: view.realm, dimension2: view.league };

	void loadTracker().then((queue) => {
		if (browserAnalyticsOptedOut()) return;
		queue.push(['setCustomUrl', url.href]);
		queue.push(['trackPageView', '', dimensions]);
	}).catch(() => {});
}
