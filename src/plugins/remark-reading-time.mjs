// biome-ignore lint/suspicious/noShadowRestrictedNames: <toString from mdast-util-to-string>
import { toString } from "mdast-util-to-string";

/**
 * Word count without the `reading-time` package: its `stream`/`util.inherits`
 * imports are Node-only and fail in browser bundles (the client preview
 * renderer imports this plugin). Same rules as src/utils/reading-stats.ts:
 * each CJK character is one word, Latin runs split on whitespace, and
 * punctuation after a CJK character folds into that word.
 */
function codeIsInRanges(code, ranges) {
	return ranges.some(([lower, upper]) => lower <= code && code <= upper);
}

function isCJK(char) {
	if (!char) return false;
	const code = char.charCodeAt(0);
	return codeIsInRanges(code, [
		[0x3040, 0x309f],
		[0x4e00, 0x9fff],
		[0xac00, 0xd7a3],
		[0x20000, 0x2ebe0],
	]);
}

function isWordBound(char) {
	return char === " " || char === "\n" || char === "\r" || char === "\t";
}

function isPunctuation(char) {
	if (!char) return false;
	const code = char.charCodeAt(0);
	return codeIsInRanges(code, [
		[0x21, 0x2f],
		[0x3a, 0x40],
		[0x5b, 0x60],
		[0x7b, 0x7e],
		[0x3000, 0x303f],
		[0xff00, 0xffef],
	]);
}

export function countWords(text) {
	if (!text) return 0;
	let words = 0;
	let start = 0;
	let end = text.length - 1;
	while (start <= end && isWordBound(text[start])) start++;
	while (end >= start && isWordBound(text[end])) end--;
	if (start > end) return 0;
	const normalized = `${text}\n`;
	for (let i = start; i <= end; i++) {
		if (
			isCJK(normalized[i]) ||
			(!isWordBound(normalized[i]) &&
				(isWordBound(normalized[i + 1]) || isCJK(normalized[i + 1])))
		) {
			words++;
		}
		if (isCJK(normalized[i])) {
			while (
				i <= end &&
				(isPunctuation(normalized[i + 1]) || isWordBound(normalized[i + 1]))
			) {
				i++;
			}
		}
	}
	return words;
}

export function remarkReadingTime() {
	return (tree, { data }) => {
		const words = countWords(toString(tree));
		const minutes = words > 0 ? Math.max(1, Math.round(words / 200)) : 0;
		data.astro.frontmatter.minutes = minutes;
		data.astro.frontmatter.words = words;
	};
}
