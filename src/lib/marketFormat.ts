const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const small = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 });
const signed = new Intl.NumberFormat('en-US', {
	signDisplay: 'exceptZero',
	minimumFractionDigits: 1,
	maximumFractionDigits: 1
});

export const formatMarketNumber = (value: number) =>
	Math.abs(value) < 1 ? small.format(value) : quantity.format(value);

const chartRate = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 10 });
const chartReciprocal = new Intl.NumberFormat('de-CH', { maximumFractionDigits: 1 });

export const formatChartPrice = (rate: number): string => {
	const decimal = chartRate.format(rate);
	if (rate > 0 && rate < 1) {
		const reciprocal = 1 / rate;
		if (Number.isFinite(reciprocal)) {
			const denominator = chartReciprocal.format(reciprocal).replaceAll('’', "'");
			return `${decimal} (1 / ${denominator})`;
		}
	}
	return decimal;
};

const reciprocalDecimals = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const reciprocalTenths = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const reciprocalWhole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** Prices under half a unit read more clearly as how many items one unit buys. */
export const formatOverviewPrice = (value: number) => {
	if (!(value > 0 && value < 0.5)) return formatMarketNumber(value);
	const reciprocal = 1 / value;
	const formatted = reciprocal >= 100
		? reciprocalWhole.format(reciprocal)
		: reciprocal >= 10
			? reciprocalTenths.format(reciprocal)
			: reciprocalDecimals.format(reciprocal);
	return `1 / ${formatted}`;
};
	
export const formatVolume = (value: number) =>
	new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, notation: 'compact' }).format(value);

export const formatMarketChange = (value: number) => `${signed.format(value)}%`;

export const rateUnit = (label: string, amount: number) =>
	amount !== 1 && /\bOrb$/.test(label) ? `${label}s` : label;
