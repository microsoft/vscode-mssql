/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { SqlAppReducers, SqlAppWebviewState } from "../../../sharedInterfaces/sqlApp/sqlApp";
import { useVscodeSelector } from "../../common/useVscodeSelector";

export function useSqlAppSelector<T>(
    selector: (state: SqlAppWebviewState) => T,
    equals?: (a: T, b: T) => boolean,
) {
    return useVscodeSelector<SqlAppWebviewState, SqlAppReducers, T>(selector, equals);
}
