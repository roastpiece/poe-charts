import trackerUrl from '../../../vendor/matomo/site-view-6.0.0.js?url';
import { browserAnalyticsOptedOut, SITE_VIEW_ENDPOINT, randomHex } from './preferences';

type TrackerCommand = [string, ...(string | ((request: string) => string))[]];
type Queue = { push: (command: TrackerCommand) => void };

let tracker: Promise<Queue> | undefined;

function loadTracker(): Promise<Queue> {
	return (tracker ??= new Promise((resolve, reject) => {
		const analyticsWindow = window as Window & { _paq?: Queue };
		const visitorId = randomHex(8);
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
				const url = new URLSearchParams(request).get('url');
				return url ? new URLSearchParams({ url, _id: visitorId }).toString() : '';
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

export function trackPageView(enabled: boolean, path: '/' | '/chart', pair?: { base: string; quote: string }): void {
	if (!enabled || browserAnalyticsOptedOut()) return;

	const url = new URL(path, location.origin);
	if (pair) url.search = new URLSearchParams({ base: pair.base, quote: pair.quote }).toString();

	void loadTracker().then((queue) => {
		if (browserAnalyticsOptedOut()) return;
		queue.push(['setCustomUrl', url.href]);
		queue.push(['trackPageView']);
	}).catch(() => {});
}
