/** Top-level names under a `##` heading in data/Categories.md. Nested bullets are notes, not filters. */
export const categoryNames = (markdown: string, heading: string): string[] => {
	const lines = markdown.split(/\r?\n/);
	const start = lines.findIndex((line) => line.trim() === `## ${heading}`);
	if (start < 0) return [];

	const names: string[] = [];
	for (const line of lines.slice(start + 1)) {
		if (line.startsWith('## ')) break;
		const item = /^- (.+)$/.exec(line);
		if (item) names.push(item[1].trim());
	}
	return names;
};

/** Listed names keep their file order. Names absent from the file follow, alphabetically. */
export const sortByCategoryList = (categories: string[], order: readonly string[]): string[] => {
	const rank = new Map(order.map((name, index) => [name.toLowerCase(), index]));
	return categories.toSorted((a, b) => {
		const left = rank.get(a.toLowerCase());
		const right = rank.get(b.toLowerCase());
		if (left != null && right != null && left !== right) return left - right;
		if (left != null) return -1;
		if (right != null) return 1;
		return a.localeCompare(b);
	});
};
