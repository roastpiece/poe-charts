export type MarketValues = {
	lowest_ratio: Record<string, number>;
	highest_ratio: Record<string, number>;
	volume_traded: Record<string, number>;
    highest_stock: Record<string, number>;
    lowest_stock: Record<string, number>;
}

export type ExchangeMarket = {
	league: string;
	market_id: string;
    market_pair: [string, string];
} & MarketValues;

export type ExchangeResponse = {
	next_change_id: number;
	markets: ExchangeMarket[];
};

export type MarketSeries = {
    league: string;
    market_id: string;
    market_pair: [string, string];
    
    data: MarketSeriesEntry[];
}

export type MarketSeriesEntry = {
    timestamp: number;
} & MarketValues;