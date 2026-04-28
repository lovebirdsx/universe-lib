/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

export function getRandomElement<T>(arr: T[]): T | undefined {
	return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * When comparing two values,
 * a negative number indicates that the first value is less than the second,
 * a positive number indicates that the first value is greater than the second,
 * and zero indicates that neither is the case.
 */
export type CompareResult = number;

export namespace CompareResult {
	export function isLessThan(result: CompareResult): boolean {
		return result < 0;
	}

	export function isLessThanOrEqual(result: CompareResult): boolean {
		return result <= 0;
	}

	export function isGreaterThan(result: CompareResult): boolean {
		return result > 0;
	}

	export function isNeitherLessOrGreaterThan(result: CompareResult): boolean {
		return result === 0;
	}

	export const greaterThan = 1;
	export const lessThan = -1;
	export const neitherLessOrGreaterThan = 0;
}

/**
 * A comparator `c` defines a total order `<=` on `T` as following:
 * `c(a, b) <= 0` iff `a` <= `b`.
 * We also have `c(a, b) == 0` iff `c(b, a) == 0`.
 */
export type Comparator<T> = (a: T, b: T) => CompareResult;

export function compareBy<TItem, TCompareBy>(
	selector: (item: TItem) => TCompareBy,
	comparator: Comparator<TCompareBy>,
): Comparator<TItem> {
	return (a, b) => comparator(selector(a), selector(b));
}

/**
 * The natural order on numbers.
 */
export const numberComparator: Comparator<number> = (a, b) => a - b;

export const booleanComparator: Comparator<boolean> = (a, b) => numberComparator(a ? 1 : 0, b ? 1 : 0);

export function reverseOrder<TItem>(comparator: Comparator<TItem>): Comparator<TItem> {
	return (a, b) => -comparator(a, b);
}

/**
 * @returns New array with all falsy values removed. The original array IS NOT modified.
 */
export function coalesce<T>(array: readonly (T | undefined | null)[]): T[] {
	return <T[]>array.filter((e) => !!e);
}

/**
 * Parse the `id` field in an array and return the id prefix and the maximum numeric suffix.
 *
 * * Only the first `count` elements are parsed.
 * * The algorithm starts from the last parsed element to derive the initial prefix and suffix.
 * * It then scans from the first element and updates the maximum suffix for ids sharing the same prefix.
 *
 * @param array The array to parse.
 * @param count Number of elements to parse.
 * @returns The parsed prefix and maximum suffix.
 */
export function parseArrayMaxIdAndPrefx<T extends { id?: string }>(
	array: T[],
	count: number,
): { prefix: string; maxSuffix: number } {
	if (array.length === 0 || count === 0) {
		return { prefix: 'id', maxSuffix: 0 };
	}

	const lastElement = array[count - 1];
	const lastId = lastElement.id;
	if (!lastId) {
		return { prefix: 'id', maxSuffix: 0 };
	}

	const match = lastId.match(/^(.*?)(\d+)$/);
	if (!match) {
		return { prefix: lastId, maxSuffix: 0 };
	}

	const prefix = match[1];
	let maxSuffix = parseInt(match[2], 10);

	for (let i = 0; i < count - 1; i++) {
		const element = array[i];
		const id = element.id;
		if (!id || !id.startsWith(prefix)) {
			continue;
		}

		const suffix = parseInt(id.substring(prefix.length), 10);
		if (isNaN(suffix)) {
			continue;
		}

		if (suffix > maxSuffix) {
			maxSuffix = suffix;
		}
	}

	return { prefix, maxSuffix };
}

/**
 * For newly added elements, ensure the `id` field is unique when an element is an object with an `id` field.
 *
 * @param value Array value.
 * @param startIndex Start index of newly added elements.
 *
 * * First, derive the maximum existing id suffix and the shared prefix.
 * * Then, starting from `startIndex`, assign ids as `prefix + maxSuffix + 1` incrementally.
 */
export function updateIdInArray(value: unknown[], startIndex: number): void {
	const element0 = value[0];
	if (typeof element0 !== 'object' || !element0) {
		return;
	}

	if (!('id' in element0)) {
		return;
	}

	const { prefix, maxSuffix } = parseArrayMaxIdAndPrefx(value as { id: string }[], startIndex);
	for (let i = startIndex; i < value.length; i++) {
		const element = value[i];
		if (typeof element !== 'object' || !element) {
			continue;
		}

		if (!('id' in element)) {
			continue;
		}

		element.id = `${prefix}${maxSuffix + i - startIndex + 1}`;
	}
}
