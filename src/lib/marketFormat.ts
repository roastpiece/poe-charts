const quantity = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const small = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 5 });
const signed = new Intl.NumberFormat('en-US', {
	signDisplay: 'exceptZero',
	minimumFractionDigits: 1,
	maximumFractionDigits: 1
});

export const formatMarketNumber = (value: number) =>
	Math.abs(value) < 1 ? small.format(value) : quantity.format(value);
	
export const formatVolume = (value: number) =>
	new Intl.NumberFormat('en-US', { maximumFractionDigits: 2, notation: 'compact' }).format(value);

export const formatMarketChange = (value: number) => `${signed.format(value)}%`;

export const rateUnit = (label: string, amount: number) =>
	amount !== 1 && /\bOrb$/.test(label) ? `${label}s` : label;
