/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/**
 * The facts for the scripts of one database, on a session of their own: a script does not wait for the
 * catalog of the whole database, and nothing is read before the first script.
 */

import { SqlReader } from "sql-core";
import { LiveCatalog, ScriptCatalog } from "sql-core/scripting";
import {
    DataPlaneSessionSource,
    DataPlaneSqlReader,
    DataPlaneSqlReaderOptions,
} from "../../performance/dataPlaneSqlReader";
import { ISqlSession } from "../sqlDataPlane/api";

/** `mssql.metadataCache.offlineMode` is on, and there is no saved copy of the facts for scripts. */
export class MetadataOfflineError extends Error {
    constructor() {
        super("Metadata network access disabled");
        this.name = "MetadataOfflineError";
    }
}

export class ScriptCatalogSession {
    private readonly reader: SqlReader;
    private session: ISqlSession | undefined;
    private catalog: LiveCatalog | undefined;

    constructor(
        private readonly source: DataPlaneSessionSource,
        options?: DataPlaneSqlReaderOptions,
    ) {
        this.reader = new DataPlaneSqlReader(source, options);
    }

    /** Opens the session. What a catalog knows of its server is good for as long as the session lives. */
    async open(): Promise<ScriptCatalog> {
        const session = await this.source.open();
        if (!this.catalog || session !== this.session) {
            this.session = session;
            this.catalog = new LiveCatalog(this.reader);
        }
        return this.catalog;
    }
}
