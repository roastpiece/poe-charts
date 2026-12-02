export const traceEndpoint = process.env.OTEL_ENDPOINT?.trim();
export const metricsEndpoint =
	process.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT?.trim() ||
	(traceEndpoint?.endsWith('/v1/traces')
		? traceEndpoint.replace(/\/v1\/traces$/, '/v1/metrics')
		: undefined);
export const telemetryEnabled = process.env.OTEL_SDK_DISABLED?.toLowerCase() !== 'true';
