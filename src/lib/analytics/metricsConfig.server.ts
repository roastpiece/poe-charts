export const traceEndpoint = Bun.env.OTEL_ENDPOINT?.trim();
export const metricsEndpoint =
	Bun.env.OTEL_EXPORTER_OTLP_METRICS_ENDPOINT?.trim() ||
	(traceEndpoint?.endsWith('/v1/traces')
		? traceEndpoint.replace(/\/v1\/traces$/, '/v1/metrics')
		: undefined);
export const telemetryEnabled = Bun.env.OTEL_SDK_DISABLED?.toLowerCase() !== 'true';
