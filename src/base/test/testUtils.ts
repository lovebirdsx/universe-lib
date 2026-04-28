/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { describe } from 'vitest';

export function flakySuite(title: string, fn: () => void) /* Suite */ {
	return describe(title, function () {
		// Vitest manages retry and timeout via config, so just run directly here
		fn();
	});
}
