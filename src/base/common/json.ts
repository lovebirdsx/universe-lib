/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { isArray, IVsPlayObjectBase, TObject } from './types';

export function getValueByJsonPath(obj: any, jsonPath: string[]): any {
	let value: any = obj;
	for (const p of jsonPath) {
		value = value[p];
	}

	return value;
}

export function setValueByJsonPath(obj: any, jsonPath: string[], value: any): void {
	if (jsonPath.length === 0) {
		Object.keys(obj).forEach((key) => delete obj[key]);
		Object.assign(obj, value);
		return;
	}

	let target: any = obj;
	for (let i = 0; i < jsonPath.length - 1; i++) {
		target = target[jsonPath[i]];
	}

	target[jsonPath[jsonPath.length - 1]] = value;
}

export function deleteFieldsByJsonPath(obj: any, jsonPath: string[], fields: string[]): void {
	const target = getValueByJsonPath(obj, jsonPath);
	for (const field of fields) {
		delete target[field];
	}
}

export function addFieldsByJsonPath(obj: any, jsonPath: string[], field: keyof any, value: any): void {
	const target = getValueByJsonPath(obj, jsonPath);
	target[field] = value;
}

export function jsonPathToString(jsonPath: string[]): string {
	return jsonPath.join('.');
}

export function stringToJsonPath(str: string): string[] {
	return str.split('.');
}

export function addFieldToJsonPathString(jsonPath: string, field: string): string {
	if (!jsonPath) {
		return field;
	}

	return `${jsonPath}.${field}`;
}

export interface IJsonModifyByPath {
	jsonPath: string[];
	value: unknown;
	propertyIndex?: number;
}

export interface IModifyInObject {
	modifies: IJsonModifyByPath[];
}

export interface IDeleteObjectEdit {
	type: 'delete';
}

export interface ICreateObjectEdit<T extends TObject = TObject> {
	type: 'create';
	object: T;
}

export interface ISetObjectEdit<T extends TObject = TObject> {
	type: 'set';
	object: T;
}

export interface IModifyObjectEdit extends IModifyInObject {
	type: 'modify';
}

export type JsonEditInObject<T extends TObject = TObject> =
	| IDeleteObjectEdit
	| ICreateObjectEdit<T>
	| IModifyObjectEdit
	| ISetObjectEdit<T>;

export interface WorkspaceJsonEdit<T extends TObject = IVsPlayObjectBase> {
	// key => uri.path;
	records: Record<string, JsonEditInObject<T>>;
}

/**
 * Order properties in `obj` according to the property order of `base`.
 * @param obj Object to order.
 * @param base Reference object used for ordering.
 * @returns A new ordered object.
 */
export function orderObject<T>(obj: T, base: T): T {
	// Different types
	if (typeof obj !== typeof base) {
		return obj;
	}

	// Array
	if (isArray(obj)) {
		const firstElementInBase = (base as unknown[])[0];
		if (!firstElementInBase) {
			return obj;
		}

		return obj.map((item) => {
			// Use the first element in base as the ordering reference
			return orderObject(item, firstElementInBase);
		}) as T;
	}
	// Non-null object
	else if (typeof obj === 'object' && obj !== null) {
		const ordered = {} as T;
		// Order obj properties by base property order
		for (const key of Object.keys(base as TObject)) {
			if (key in obj) {
				ordered[key as keyof T] = orderObject(obj[key as keyof T], base[key as keyof T]);
			}
		}

		// Append properties that do not exist in base
		for (const key of Object.keys(obj)) {
			if (!(key in (base as TObject))) {
				ordered[key as keyof T] = orderObject(obj[key as keyof T], {} as T[keyof T]);
			}
		}

		return ordered;
	}

	// Other primitive/value types
	return obj;
}

/**
 * Serialize an object in a stable order using `base` property order.
 * @param obj Object to serialize.
 * @param base Reference object used for ordering.
 * @returns Serialized string.
 */
export function stableStringify<T extends TObject>(obj: T, base: T): string {
	return JSON.stringify(orderObject(obj, base));
}

const objectIds = new WeakMap<TObject, number>();
let currentId = 0;
/**
 * Get a unique object id for debugging.
 */
export function getObjectId(obj: TObject): number {
	if (!objectIds.has(obj)) {
		objectIds.set(obj, currentId++);
	}
	return objectIds.get(obj)!;
}

export function stringify<T extends TObject>(obj: T): string {
	return JSON.stringify(obj, undefined, 2);
}

export function parseJsonSafe(content: string): TObject | undefined {
	try {
		return JSON.parse(content);
	} catch {
		return undefined;
	}
}

/** Remove fields whose value is null in `data`. */
export function removeNullField(data: unknown): unknown {
	if (data === undefined) {
		return undefined;
	}

	if (data === null) {
		return undefined;
	}

	if (typeof data !== 'object') {
		return data;
	}

	if (data instanceof Array) {
		const array: unknown[] = [];
		for (const d of data) {
			array.push(removeNullField(d));
		}
		return array;
	}

	const obj: Record<string, unknown> = {};
	for (const key in data) {
		const d = removeNullField((data as Record<string, unknown>)[key]);
		if (d !== undefined) {
			obj[key] = d;
		}
	}
	return obj;
}

export function applyDiff(data: unknown, base: unknown): unknown {
	if (data === undefined) {
		return base;
	}

	// Historically, null in the diff payload represented undefined in data
	if (data === null) {
		return undefined;
	}

	if (base === undefined) {
		return data;
	}

	// In current editor conventions, undefined is used consistently, so base should never be null
	if (base === null) {
		throw new Error('Base can not be null');
	}

	if (typeof data !== 'object') {
		return data;
	}

	if (typeof base !== 'object') {
		return data;
	}

	// If base is an array, data has only two relevant cases:
	// Empty: already handled above
	// Non-empty: take data as-is
	if (base instanceof Array) {
		return data;
	}

	const result = {};

	// Fields that exist only in data
	for (const key in data) {
		const baseValue = (base as Record<string, unknown>)[key];
		if (baseValue === undefined) {
			const dataValue = (data as Record<string, unknown>)[key];

			// Process only when dataValue is not null, to handle these cases:
			// 1. Runtime object removed a template field and marks it as null
			// 2. Template itself removed a field, leading to dataValue === null
			// 3. In both cases, the runtime field should be removed
			if (dataValue !== null) {
				(result as Record<string, unknown>)[key] = removeNullField(dataValue);
			}
		}
	}

	for (const key in base) {
		const vData = (data as Record<string, unknown>)[key];
		const vBase = (base as Record<string, unknown>)[key];
		if (vData === undefined) {
			// Fields that exist only in base
			(result as Record<string, unknown>)[key] = vBase;
		} else {
			// null means the original field value was undefined
			if (vData !== null) {
				const typeData = typeof vData;
				const typeBase = typeof vBase;
				if (typeData !== typeBase) {
					(result as Record<string, unknown>)[key] = vData;
				} else {
					if (typeData === 'object') {
						const diff = applyDiff(vData, vBase);
						if (diff !== undefined) {
							(result as Record<string, unknown>)[key] = diff;
						}
					} else {
						(result as Record<string, unknown>)[key] = vData;
					}
				}
			}
		}
	}

	return result;
}

export function deepEquals<T>(x: T, y: T): boolean {
	if (x === y) {
		return true;
	}

	const typeX = typeof x;
	const typeY = typeof y;

	if (typeX !== typeY) {
		return false;
	}

	if (typeX !== 'object' || x === undefined || y === undefined || x === null || y === null) {
		return false;
	}

	if (x instanceof Array) {
		if (x.length !== (y as unknown as unknown[]).length) {
			return false;
		}

		for (let i = 0; i < x.length; i++) {
			if (!deepEquals(x[i], (y as unknown as unknown[])[i])) {
				return false;
			}
		}
	} else {
		for (const key in x) {
			if (!deepEquals(x[key], y[key])) {
				return false;
			}
		}

		for (const key in y) {
			if (x[key] === undefined && y[key] !== undefined) {
				return false;
			}
		}
	}

	return true;
}

export function deepClone<T>(obj: T): T {
	if (typeof obj !== 'object' || obj === null) {
		return obj;
	}

	let result: any;
	if (obj instanceof Date) {
		result = new Date(obj);
	} else if (obj instanceof RegExp) {
		result = new RegExp(obj);
	} else if (Array.isArray(obj)) {
		result = [];
		obj.forEach((item, index) => {
			result[index] = deepClone(item);
		});
	} else {
		result = Object.create(Object.getPrototypeOf(obj));
		Object.keys(obj).forEach((key) => {
			result[key] = deepClone((obj as any)[key]);
		});
	}

	return result as T;
}

export function createDiff(origin: unknown, base: unknown): unknown {
	if (base === undefined) {
		return origin;
	}

	// base is present while origin is undefined; use null because undefined is not serializable in JSON
	if (origin === undefined) {
		return null;
	}

	if (typeof origin !== 'object' || typeof base !== 'object') {
		return origin;
	}

	// For arrays: return undefined if identical, otherwise return origin
	// O: [1, 2, 3] B:[1, 2, 3] D: undefined
	// O: [1, 2] B:[1, 2, 3] D: [1, 2]
	if (base instanceof Array) {
		const oa = origin as unknown[];
		if (base.length !== oa.length) {
			return origin;
		}

		return deepEquals(base, origin) ? undefined : origin;
	}

	let differentFields = 0;
	const result = {};

	// Fields that exist only in origin
	for (const key in origin) {
		if ((base as Record<string, unknown>)[key] === undefined) {
			const d = (origin as Record<string, unknown>)[key];
			(result as Record<string, unknown>)[key] = d;
			differentFields++;
		}
	}

	for (const key in base) {
		const vFrom = (origin as Record<string, unknown>)[key];
		const vTo = (base as Record<string, unknown>)[key];

		// Fields that exist in both origin and base
		if (vFrom !== undefined) {
			const typeFrom = typeof vFrom;
			const typeTo = typeof vTo;
			if (typeFrom === typeTo && typeFrom === 'object') {
				const data = createDiff(vFrom, vTo);
				if (data !== undefined) {
					(result as Record<string, unknown>)[key] = data;
					differentFields++;
				}
			} else {
				if (vFrom !== vTo) {
					(result as Record<string, unknown>)[key] = vFrom;
					differentFields++;
				}
			}
		} else {
			(result as Record<string, unknown>)[key] = null;
			differentFields++;
		}
	}

	if (differentFields === 0) {
		return undefined;
	}

	return result;
}
