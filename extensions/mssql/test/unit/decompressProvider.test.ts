/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as chai from "chai";
import * as sinon from "sinon";
import sinonChai from "sinon-chai";
import * as fs from "fs/promises";
import { readFileSync } from "fs";
import * as os from "os";
import * as path from "path";
import * as tar from "tar";
import * as tmp from "tmp";
import DecompressProvider from "../../src/languageservice/decompressProvider";
import { IPackage } from "../../src/languageservice/interfaces";
import { createStubLogger } from "./utils";

chai.use(sinonChai);

suite("DecompressProvider tar", () => {
    let sandbox: sinon.SinonSandbox;
    let tempDir: string;
    let archive: tmp.SynchrounousResult;
    let pkg: IPackage;

    setup(async () => {
        sandbox = sinon.createSandbox();
        tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "mssql-decompress-"));
        archive = tmp.fileSync({ postfix: ".tar.gz" });
        const installPath = path.join(tempDir, "installed");
        await fs.mkdir(installPath);
        pkg = { url: "", tmpFile: archive, installPath, isZipFile: false };
    });

    teardown(async () => {
        sandbox.restore();
        archive.removeCallback();
        await fs.rm(tempDir, { recursive: true, force: true });
    });

    test("extracts gzip content before reporting the unpacked entry count", async () => {
        const source = path.join(tempDir, "source");
        await fs.mkdir(path.join(source, "nested"), { recursive: true });
        await fs.writeFile(path.join(source, "service"), "service binary");
        await fs.writeFile(path.join(source, "nested", "config.json"), '{"enabled":true}');
        await tar.create({ file: archive.name, gzip: true, cwd: source }, ["service", "nested"]);
        const logger = createStubLogger(sandbox);
        logger.info.callsFake(() => {
            expect(readFileSync(path.join(pkg.installPath, "service"), "utf8")).to.equal(
                "service binary",
            );
        });

        await new DecompressProvider().decompress(pkg, logger);

        expect(
            await fs.readFile(path.join(pkg.installPath, "nested", "config.json"), "utf8"),
        ).to.equal('{"enabled":true}');
        expect(logger.info).to.have.been.calledWith("Done! 3 files unpacked.\n");
    });

    test("rejects extraction failures without logging successful completion", async () => {
        archive.removeCallback();
        const logger = createStubLogger(sandbox);
        let failure: NodeJS.ErrnoException | undefined;

        try {
            await new DecompressProvider().decompress(pkg, logger);
        } catch (error) {
            failure = error as NodeJS.ErrnoException;
        }

        expect(failure?.code).to.equal("ENOENT");
        expect(logger.info).not.to.have.been.called;
    });

    test("rejects per-entry write failures without reporting an incomplete install as successful", async () => {
        const source = path.join(tempDir, "source");
        await fs.mkdir(source);
        await fs.writeFile(path.join(source, "service"), "service binary");
        await tar.create({ file: archive.name, gzip: true, cwd: source }, ["service"]);
        const conflictingDirectory = path.join(pkg.installPath, "service");
        await fs.mkdir(conflictingDirectory);
        await fs.writeFile(path.join(conflictingDirectory, "existing"), "keep");
        const logger = createStubLogger(sandbox);
        let failure: NodeJS.ErrnoException | undefined;

        try {
            await new DecompressProvider().decompress(pkg, logger);
        } catch (error) {
            failure = error as NodeJS.ErrnoException;
        }

        expect(failure?.code).to.equal("ENOTEMPTY");
        expect(logger.info).not.to.have.been.called;
        expect(await fs.readFile(path.join(conflictingDirectory, "existing"), "utf8")).to.equal(
            "keep",
        );
    });
});
