/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as vscode from "vscode";
import { catalogSnapshot } from "../sharedInterfaces/sqlApp/catalog.generated";
import type { Catalog } from "../sharedInterfaces/sqlApp/sqlAppCore";
import type { CatalogStatus } from "../sharedInterfaces/sqlApp/sqlApp";
import { logger } from "../models/logger";
import { getErrorMessage } from "../utils/utils";

export const remoteCatalogUrlSetting = "mssql.sqlApp.remoteCatalogUrl";
const etagKey = "sqlApp.catalog.etag";
const cacheFolder = "sqlApp";
const cacheFile = "catalog.json";
const fetchTimeoutMs = 10_000;

export interface CatalogResult {
    catalog: Catalog;
    status: CatalogStatus;
}

/** True when a parsed document looks like a catalog this version understands. */
export function isUsableCatalog(raw: unknown): raw is Catalog {
    if (!raw || typeof raw !== "object") {
        return false;
    }
    const c = raw as Catalog;
    return (
        c.schemaVersion === catalogSnapshot.schemaVersion &&
        Array.isArray(c.items) &&
        Array.isArray(c.prompts) &&
        Array.isArray(c.blocks) &&
        !!c.taxonomy &&
        Array.isArray(c.taxonomy.stages) &&
        typeof c.hubBaseUrl === "string"
    );
}

/** Network failures (as opposed to a bad response) mean "offline". */
export function isOfflineError(error: unknown): boolean {
    const text = `${getErrorMessage(error)} ${String((error as { cause?: unknown })?.cause ?? "")}`;
    return /ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|ETIMEDOUT|ENETUNREACH|fetch failed|network|aborted/i.test(
        text,
    );
}

/**
 * The catalog for the gallery. The bundled snapshot by default (D10). When
 * `mssql.sqlApp.remoteCatalogUrl` is set, the remote catalog is fetched with an ETag, validated
 * and cached in global storage; failures fall back to the cache or the snapshot with a banner.
 */
export class SqlAppCatalogService {
    private _current: CatalogResult = { catalog: catalogSnapshot, status: { source: "snapshot" } };
    private _loading: Promise<CatalogResult> | undefined;
    private readonly _onDidChange = new vscode.EventEmitter<CatalogResult>();
    public readonly onDidChange = this._onDidChange.event;

    constructor(
        private readonly _context: vscode.ExtensionContext,
        private readonly _fetch: typeof fetch = (input, init) => fetch(input, init),
    ) {}

    public get current(): CatalogResult {
        return this._current;
    }

    public get catalog(): Catalog {
        return this._current.catalog;
    }

    private get remoteUrl(): string {
        return (
            vscode.workspace.getConfiguration().get<string>(remoteCatalogUrlSetting) ?? ""
        ).trim();
    }

    private get cacheUri(): vscode.Uri {
        return vscode.Uri.joinPath(this._context.globalStorageUri, cacheFolder, cacheFile);
    }

    /** Loads (once, unless forced) and returns the catalog. Never throws. */
    public load(force = false): Promise<CatalogResult> {
        if (!this.remoteUrl) {
            this._current = { catalog: catalogSnapshot, status: { source: "snapshot" } };
            return Promise.resolve(this._current);
        }
        if (!this._loading || force) {
            this._loading = this.loadRemote().then((result) => {
                this._current = result;
                this._onDidChange.fire(result);
                return result;
            });
        }
        return this._loading;
    }

    private async loadRemote(): Promise<CatalogResult> {
        const url = this.remoteUrl;
        const cached = await this.readCache();
        if (!/^https:\/\//i.test(url)) {
            logger.warn("SQL app: the remote catalog URL must use https; using the built-in set.");
            return { catalog: catalogSnapshot, status: { source: "snapshot", banner: "fallback" } };
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), fetchTimeoutMs);
        try {
            const etag = this._context.globalState.get<string>(etagKey);
            const response = await this._fetch(url, {
                headers: {
                    Accept: "application/json",
                    ...(etag && cached ? { "If-None-Match": etag } : {}),
                },
                signal: controller.signal,
            });
            if (response.status === 304 && cached) {
                return { catalog: cached, status: { source: "cache" } };
            }
            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }
            const body: unknown = await response.json();
            if (!isUsableCatalog(body)) {
                logger.warn(
                    "SQL app: the remote catalog failed validation; using the built-in set.",
                );
                return {
                    catalog: catalogSnapshot,
                    status: { source: "snapshot", banner: "fallback" },
                };
            }
            await this.writeCache(body, response.headers.get("etag") ?? undefined);
            return { catalog: body, status: { source: "remote" } };
        } catch (error) {
            logger.warn(`SQL app: could not load the remote catalog: ${getErrorMessage(error)}`);
            if (isOfflineError(error)) {
                return cached
                    ? { catalog: cached, status: { source: "cache", banner: "offline" } }
                    : {
                          catalog: catalogSnapshot,
                          status: { source: "snapshot", banner: "offline" },
                      };
            }
            return { catalog: catalogSnapshot, status: { source: "snapshot", banner: "fallback" } };
        } finally {
            clearTimeout(timer);
        }
    }

    private async readCache(): Promise<Catalog | undefined> {
        try {
            const bytes = await vscode.workspace.fs.readFile(this.cacheUri);
            const parsed: unknown = JSON.parse(Buffer.from(bytes).toString("utf8"));
            return isUsableCatalog(parsed) ? parsed : undefined;
        } catch {
            return undefined;
        }
    }

    private async writeCache(catalog: Catalog, etag: string | undefined): Promise<void> {
        try {
            await vscode.workspace.fs.createDirectory(
                vscode.Uri.joinPath(this._context.globalStorageUri, cacheFolder),
            );
            await vscode.workspace.fs.writeFile(
                this.cacheUri,
                Buffer.from(JSON.stringify(catalog), "utf8"),
            );
            await this._context.globalState.update(etagKey, etag);
        } catch (error) {
            logger.warn(`SQL app: could not cache the catalog: ${getErrorMessage(error)}`);
        }
    }

    public dispose(): void {
        this._onDidChange.dispose();
    }
}
