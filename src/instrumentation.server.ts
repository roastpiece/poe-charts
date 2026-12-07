import { createRequire } from 'node:module';
import { trace, type Context, type TextMapGetter } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { metricsEndpoint, telemetryEnabled, traceEndpoint } from '#lib/analytics/metricsConfig.server.ts';
import { appVersion } from '#lib/version.ts';
import { createLogger, errorFields } from '#lib/common/logger.ts';

const log = createLogger('telemetry');

// The production Node adapter writes directly to the console after instrumentation loads.
if (import.meta.env.PROD) {
	const adapter = createLogger('runtime');
	console.log = (message: unknown) => {
		if (typeof message === 'string' && message.startsWith('Listening on ')) {
			adapter.info('server.listening', 'Server listening', { address: message.slice('Listening on '.length) });
		} else {
			adapter.info('runtime.info', 'Runtime diagnostic');
		}
	};
	console.info = console.log;
	console.debug = () => adapter.debug('runtime.debug', 'Runtime debug diagnostic');
	console.warn = (message: unknown) => {
		if (typeof message === 'string' && message.startsWith('ORIGIN is ignored')) {
			adapter.warn('server.origin_ignored', 'The configured SvelteKit origin takes precedence');
		} else {
			adapter.warn('runtime.warning', 'Runtime warning', message instanceof Error ? errorFields(message) : undefined);
		}
	};
	console.error = (error: unknown) => {
		if (typeof error === 'string' && error.startsWith('Could not determine request origin:')) {
			adapter.error('server.invalid_request_origin', 'Could not determine request origin');
		} else {
			adapter.error('runtime.error', 'Runtime error', errorFields(error));
		}
	};
}

class ServerTraceContextPropagator extends W3CTraceContextPropagator {
	extract(context: Context, carrier: unknown, getter: TextMapGetter): Context {
		const extracted = super.extract(context, carrier, getter);
		const activeSpan = trace.getSpanContext(context);
		const incomingSpan = trace.getSpanContext(extracted);

		// SvelteKit also extracts the request headers. Keep its spans under the active HTTP span.
		if (activeSpan && !activeSpan.isRemote && activeSpan.traceId === incomingSpan?.traceId) {
			return context;
		}
		return extracted;
	}
}

if (telemetryEnabled && (traceEndpoint || metricsEndpoint)) {
	const sdk = new NodeSDK({
		serviceName: process.env.OTEL_SERVICE_NAME?.trim() || 'poe-charts',
		resource: defaultResource().merge(resourceFromAttributes({ 'service.version': appVersion })),
		textMapPropagator: new ServerTraceContextPropagator(),
		...(traceEndpoint ? { traceExporter: new OTLPTraceExporter({ url: traceEndpoint }) } : { spanProcessors: [] }),
		instrumentations: traceEndpoint ? [
			new HttpInstrumentation({ disableOutgoingRequestInstrumentation: true }),
			new PgInstrumentation({ requireParentSpan: true })
		] : [],
		metricReaders: metricsEndpoint ? [
			new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter({ url: metricsEndpoint }) })
		] : [],
		logRecordProcessors: []
	});

	sdk.start();
	// Patch the modules through their require hooks before the adapter loads its ESM entry point.
	if (traceEndpoint) {
		const require = createRequire(import.meta.url);
		require('node:http');
		require('pg');
	}

	process.once('sveltekit:shutdown', () => {
		void sdk.shutdown().catch((error: unknown) => {
			log.error('telemetry.shutdown_failed', 'Failed to shut down OpenTelemetry', errorFields(error));
		});
	});
}
