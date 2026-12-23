/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { expect } from "chai";
import * as sinon from "sinon";
import { isLocalSqlServerStarting, SqlStartupRetry } from "../../src/services/sqlStartupRetry";

suite("SQL startup retry", () => {
    const starting =
        "A connection was successfully established with the server, but then an error occurred during the pre-login handshake. (provider: TCP Provider, error: 35)";
    let clock: sinon.SinonFakeTimers;

    setup(() => {
        clock = sinon.useFakeTimers();
    });

    teardown(() => {
        clock.restore();
    });

    test("recognizes a local server that is starting", () => {
        for (const server of ["localhost", "127.0.0.1,2433", "tcp:localhost,1433"]) {
            expect(isLocalSqlServerStarting({ server }, starting), server).to.be.true;
        }
        expect(isLocalSqlServerStarting({ server: "devbox", containerName: "sql1" }, starting)).to
            .be.true;
        expect(isLocalSqlServerStarting({ server: "devbox" }, starting)).to.be.false;
    });

    test("leaves every other error alone", () => {
        for (const message of [
            undefined,
            "",
            "Login failed for user 'sa'.",
            "No connection could be made because the target machine actively refused it.",
            "An error occurred during the pre-login handshake. (provider: SSL Provider, error: 31 - Encryption(ssl/tls) handshake failed)",
            "An error occurred during the pre-login handshake. The certificate chain was issued by an authority that is not trusted.",
        ]) {
            expect(isLocalSqlServerStarting({ server: "localhost" }, message), message).to.be.false;
        }
    });

    test("stops at the connection's own timeout", () => {
        const connection = (connectTimeout?: number) =>
            ({ server: "localhost", connectTimeout }) as ConstructorParameters<
                typeof SqlStartupRetry
            >[0];
        const short = new SqlStartupRetry(connection(5));
        const standard = new SqlStartupRetry(connection());

        clock.tick(3_000);
        expect(short.shouldRetry(starting)).to.be.true;
        clock.tick(2_000);
        expect(short.shouldRetry(starting)).to.be.false;
        clock.tick(20_000);
        expect(standard.shouldRetry(starting)).to.be.true;
        clock.tick(5_000);
        expect(standard.shouldRetry(starting)).to.be.false;
    });
});
