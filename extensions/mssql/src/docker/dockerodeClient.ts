/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as path from "path";
import type Dockerode from "dockerode";
import fixPath from "fix-path";
import { requireSplitModule } from "../utils/splitModule";
import type * as DockerodeEntry from "./dockerodeEntry";

let dockerodeClient: Dockerode | undefined;

function loadDockerode(): typeof Dockerode {
    // Kept out of dist/extension.js: dockerode brings in ssh2 and grpc-js.
    //  - bundled: __dirname = <ext>/dist      -> dist/dockerodeProvider.js
    //  - tsc/out: __dirname = out/src/docker  -> out/src/docker/dockerodeEntry.js
    return requireSplitModule<typeof DockerodeEntry>([
        path.join(__dirname, "dockerodeProvider.js"),
        path.join(__dirname, "dockerodeEntry.js"),
    ]).Dockerode;
}

export function getDockerodeClient(): Dockerode {
    // Keep PATH aligned with user shell for Docker socket/env discovery when launched from VS Code.
    fixPath();

    if (!dockerodeClient) {
        const Docker = loadDockerode();
        dockerodeClient = new Docker();
    }

    return dockerodeClient;
}
