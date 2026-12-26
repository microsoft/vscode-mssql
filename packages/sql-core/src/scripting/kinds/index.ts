/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { ObjectKind } from "../context";
import { ScriptObjectType } from "../types";
import { dataType, tableType, xmlSchemaCollection } from "./dataTypes";
import { linkedServer } from "./linkedServers";
import { boundDefault, boundRule, functionKind, procedure, view } from "./modules";
import { applicationRole, role, schema, user } from "./principals";
import { securityPolicy, sequence, synonym } from "./programmability";
import { serverAudit, serverAuditSpecification } from "./serverAudits";
import { credential, cryptographicProvider, endpoint, errorMessage } from "./serverObjects";
import { login, serverRole } from "./serverPrincipals";
import {
    columnEncryptionKey,
    columnMasterKey,
    externalDataSource,
    externalFileFormat,
    partitionFunction,
    partitionScheme,
} from "./storage";
import { table } from "./table";
import { check, defaultKind, foreignKey, index, key, statistic } from "./tableParts";
import { databaseTrigger, serverTrigger, trigger } from "./triggers";

/** All types, in the order in which a script of more than one object makes them. */
export const kinds: Readonly<Record<ScriptObjectType, ObjectKind>> = {
    cryptographicProvider,
    credential,
    login,
    serverRole,
    linkedServer,
    endpoint,
    errorMessage,
    serverAudit,
    serverAuditSpecification,
    role,
    applicationRole,
    user,
    schema,
    boundDefault,
    boundRule,
    xmlSchemaCollection,
    dataType,
    partitionFunction,
    partitionScheme,
    columnMasterKey,
    columnEncryptionKey,
    externalDataSource,
    externalFileFormat,
    sequence,
    tableType,
    synonym,
    table,
    view,
    function: functionKind,
    procedure,
    index,
    key,
    default: defaultKind,
    foreignKey,
    check,
    statistic,
    trigger,
    securityPolicy,
    databaseTrigger,
    serverTrigger,
};

/** True for the things of the server. The others are in a database. */
export const isOnServer = (type: ScriptObjectType): boolean =>
    kinds[type].serverPermissions !== undefined;
const order = Object.keys(kinds);
export const rankOf = (type: ScriptObjectType): number => order.indexOf(type);
