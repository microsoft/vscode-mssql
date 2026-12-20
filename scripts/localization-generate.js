/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const fsSync = require("fs");
const fs = require("fs").promises;
const path = require("path");
const logger = require("./terminal-logger");

/**
 * Describes the inputs of a generation run: the translated XLIFF files, this script, and the
 * formatter settings. A run whose inputs match the previous run and whose outputs still exist is
 * skipped, because loading @vscode/l10n-dev alone takes seconds.
 */
function getInputSignature(xliffDir, xliffFiles, rootPath) {
    const inputs = [
        ...xliffFiles.map((f) => path.join(xliffDir, f)),
        __filename,
        path.join(__dirname, "file-utils.js"),
        path.join(rootPath, ".oxfmtrc.json"),
    ];
    return inputs.map((file) => {
        const stat = fsSync.statSync(file, { throwIfNoEntry: false });
        return [path.relative(rootPath, file), stat?.size ?? -1, stat?.mtimeMs ?? -1];
    });
}

function getStampPath(rootPath, xliffPrefix, extensionPath) {
    const key = `${xliffPrefix}-${path.relative(rootPath, extensionPath)}`.replace(
        /[^\w.-]+/g,
        "_",
    );
    return path.join(rootPath, "node_modules", ".cache", "localization-generate", `${key}.json`);
}

function isUpToDate(stampPath, signature) {
    try {
        const stamp = JSON.parse(fsSync.readFileSync(stampPath, "utf8"));
        return (
            JSON.stringify(stamp.signature) === JSON.stringify(signature) &&
            stamp.outputs.length > 0 &&
            stamp.outputs.every((file) => fsSync.existsSync(file))
        );
    } catch {
        return false;
    }
}

/**
 * Generates runtime localization files for a single extension from root localization directory
 * @param {string} xliffPrefix - Prefix for XLIFF files (e.g., 'vscode-mssql', 'sql-database-projects')
 * @param {string} extensionPath - Path to extension directory (relative to root or absolute)
 */
async function generateRuntimeLocalizationForExtension(xliffPrefix, extensionPath) {
    logger.header(`Generating Runtime Localization: ${xliffPrefix}`);

    // Resolve paths - support both relative and absolute extension paths
    const resolvedExtensionPath = path.isAbsolute(extensionPath)
        ? extensionPath
        : path.resolve(process.cwd(), extensionPath);

    // Read from root localization directory
    const rootPath = path.resolve(__dirname, "..");
    const xliffDir = path.join(rootPath, "localization", "xliff");

    try {
        // Read all XLIFF files from root localization directory that match this extension's prefix
        let allXliffFiles;
        try {
            allXliffFiles = await fs.readdir(xliffDir);
        } catch (error) {
            logger.error(`No root localization directory found: ${xliffDir}`);
            return { processed: 0, generated: 0 };
        }

        // Filter for files matching this extension's prefix
        const xliffFiles = allXliffFiles.filter(
            (f) => f.startsWith(xliffPrefix) && f.endsWith(".xlf"),
        );

        if (xliffFiles.length === 0) {
            logger.warning(`No XLIFF files found for prefix: ${xliffPrefix}`);
            return { processed: 0, generated: 0 };
        }

        const translatedFiles = xliffFiles.filter((f) => f !== `${xliffPrefix}.xlf`);
        const signature = getInputSignature(xliffDir, translatedFiles, rootPath);
        const stampPath = getStampPath(rootPath, xliffPrefix, resolvedExtensionPath);
        if (isUpToDate(stampPath, signature)) {
            logger.info(`Runtime localization for ${xliffPrefix} is up to date.`);
            return { processed: 0, generated: 0 };
        }

        logger.info(`Found ${xliffFiles.length} XLIFF files to process for ${xliffPrefix}`);

        const vscodel10n = require("@vscode/l10n-dev");
        const { writeJsonAndFormat } = require("./file-utils");
        let processedLanguages = 0;
        let generatedFiles = 0;
        let failed = false;
        const outputs = [];

        // Set up output directories in extension
        const l10nDir = path.join(resolvedExtensionPath, "l10n");
        const packageDir = resolvedExtensionPath;

        // Ensure output directories exist
        await fs.mkdir(l10nDir, { recursive: true });

        // Process each XLIFF file (except the source file)
        for (const xliffFile of xliffFiles) {
            // Skip the source XLIFF file (English template)
            if (xliffFile === `${xliffPrefix}.xlf`) {
                logger.debug(`Skipping source file: ${xliffFile}`);
                continue;
            }

            logger.step(`Processing language file: ${xliffFile}`);

            try {
                // Read XLIFF file content
                const xliffFilePath = path.join(xliffDir, xliffFile);
                const xliffFileContents = await fs.readFile(xliffFilePath, "utf8");

                // Parse XLIFF and extract localization data
                const l10nDetailsArrayFromXlf =
                    await vscodel10n.getL10nFilesFromXlf(xliffFileContents);

                // Process each localization entry
                for (const fileContent of l10nDetailsArrayFromXlf) {
                    if (fileContent.name === "bundle") {
                        // Generate bundle localization file
                        let fileName = `bundle.l10n.${fileContent.language}.json`;

                        // English uses default filename without language code
                        if (fileContent.language === "enu") {
                            fileName = "bundle.l10n.json";
                        }

                        const filePath = path.join(l10nDir, fileName);
                        const formatted = await writeJsonAndFormat(filePath, fileContent.messages);
                        if (formatted) {
                            logger.success(`Created and formatted bundle file: ${fileName}`);
                        } else {
                            failed = true;
                            logger.warning(`Created bundle file: ${fileName} (formatting failed)`);
                        }
                        outputs.push(filePath);
                        generatedFiles++;
                    } else if (fileContent.name === "package") {
                        // Skip English package files (manually maintained)
                        if (fileContent.language === "enu") {
                            logger.debug("Skipping English package file (manually maintained)");
                            continue;
                        }

                        // Generate package localization file
                        const fileName = `package.nls.${fileContent.language}.json`;
                        const filePath = path.join(packageDir, fileName);
                        const formatted = await writeJsonAndFormat(filePath, fileContent.messages);
                        if (formatted) {
                            logger.success(`Created and formatted package file: ${fileName}`);
                        } else {
                            failed = true;
                            logger.warning(`Created package file: ${fileName} (formatting failed)`);
                        }
                        outputs.push(filePath);
                        generatedFiles++;
                    }
                }

                processedLanguages++;
            } catch (error) {
                failed = true;
                logger.error(`Failed to process ${xliffFile}: ${error.message}`);
            }
        }

        // Record the run only when every file was generated, so a failure is retried next time.
        if (!failed) {
            await fs.mkdir(path.dirname(stampPath), { recursive: true });
            await fs.writeFile(stampPath, JSON.stringify({ signature, outputs }));
        }

        logger.success(`Runtime localization generation for ${xliffPrefix} completed!`);
        logger.info(
            `Summary: Processed ${processedLanguages} languages, generated ${generatedFiles} files`,
        );

        return { processed: processedLanguages, generated: generatedFiles };
    } catch (error) {
        logger.error(`Runtime localization generation failed: ${error.message}`);
        throw error;
    }
}

module.exports = {
    generateRuntimeLocalizationForExtension,
};

if (require.main === module) {
    // Require xliffPrefix and extensionPath as command line arguments
    const xliffPrefix = process.argv[2];
    const extensionPath = process.argv[3] || ".";

    if (!xliffPrefix) {
        logger.error("Usage: node localization-generate.js <xliffPrefix> [extensionPath]");
        logger.error("Example: node localization-generate.js vscode-mssql ./extensions/mssql");
        process.exit(1);
    }

    generateRuntimeLocalizationForExtension(xliffPrefix, extensionPath)
        .then(() => {
            logger.success("Script completed successfully!");
            process.exit(0);
        })
        .catch((error) => {
            logger.error(`Script failed: ${error.message}`);
            process.exit(1);
        });
}
