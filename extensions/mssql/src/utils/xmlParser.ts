/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { DOMParser, DOMParserOptions } from "@xmldom/xmldom";

/**
 * Creates an @xmldom/xmldom DOMParser, loading the library on first use. Several modules that are
 * part of activation parse XML only for specific features (live plans, DAB, publish, deployment),
 * so a top-level import would run xmldom on every activation for nothing. The bundler keeps the
 * library in dist/extension.js but only runs its code on this first call.
 */
export function createDomParser(options?: DOMParserOptions): DOMParser {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const xmldom = require("@xmldom/xmldom") as typeof import("@xmldom/xmldom");
    return new xmldom.DOMParser(options);
}
