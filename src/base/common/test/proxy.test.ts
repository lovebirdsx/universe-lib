/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { describe, it, expect } from 'vitest';

describe('Proxy', () => {
	it('observe prop modification', () => {
		let setCallCount = 0;

		const data: Record<string, any> = {};
		const handler = {
			set(target: Record<string, any>, prop: string, value: any) {
				setCallCount++;
				target[prop] = value;
				return true;
			},
		};
		const proxy = new Proxy(data, handler);
		proxy.foo = 'bar';
		expect(proxy.foo).toBe('bar');
		expect(setCallCount).toBe(1);
	});
});
