import { createRequire } from 'node:module';
import { trace, type Context, type TextMapGetter } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { appVersion } from '$lib/version';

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

const endpoint = process.env.OTEL_ENDPOINT?.trim();

if (endpoint && process.env.OTEL_SDK_DISABLED?.toLowerCase() !== 'true') {
	const sdk = new NodeSDK({
		serviceName: process.env.OTEL_SERVICE_NAME?.trim() || 'poe-charts',
		resource: defaultResource().merge(resourceFromAttributes({ 'service.version': appVersion })),
		textMapPropagator: new ServerTraceContextPropagator(),
		traceExporter: new OTLPTraceExporter({ url: endpoint }),
		instrumentations: [
			new HttpInstrumentation({ disableOutgoingRequestInstrumentation: true }),
			new PgInstrumentation({ requireParentSpan: true })
		],
		metricReaders: [],
		logRecordProcessors: []
	});

	sdk.start();
	// Patch the modules through their require hooks before the adapter loads its ESM entry point.
	const require = createRequire(import.meta.url);
	require('node:http');
	require('pg');

	process.once('sveltekit:shutdown', () => {
		void sdk.shutdown().catch((error: unknown) => {
			console.error('Failed to shut down OpenTelemetry', error);
		});
	});
}
