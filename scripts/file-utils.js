/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

const fsSync = require("fs");
const fs = require("fs").promises;
const path = require("path");

// Generated XLF files can opt into CRLF at the OneLoc boundary.
const CRLF = "\r\n";

const oxfmtConfigPath = path.join(__dirname, "..", ".oxfmtrc.json");
// Keys of .oxfmtrc.json that select files rather than set format options.
const fileSelectionKeys = new Set(["$schema", "ignorePatterns", "overrides", "associations"]);

/**
 * Returns the format options from .oxfmtrc.json that apply to a file. The oxfmt API does not
 * read config files, so the base options and matching overrides are applied here.
 * @param {string} filePath - File the options are for
 * @returns {object} oxfmt format options
 */
function formatOptionsFor(filePath) {
    const config = JSON.parse(fsSync.readFileSync(oxfmtConfigPath, "utf8"));
    const options = Object.fromEntries(
        Object.entries(config).filter(([key]) => !fileSelectionKeys.has(key)),
    );
    const fileName = path.basename(filePath);
    for (const override of config.overrides ?? []) {
        if (override.files.some((pattern) => path.matchesGlob(fileName, pattern))) {
            Object.assign(options, override.options);
        }
    }
    return options;
}

/**
 * Formats content with oxfmt, using the repository's .oxfmtrc.json
 * @param {string} filePath - Path used to select options and infer the language
 * @param {string} content - File content to format
 * @returns {Promise<string>} Formatted content
 */
async function formatContent(filePath, content) {
    const { format } = await import("oxfmt");
    const result = await format(filePath, content, formatOptionsFor(filePath));
    if (result.errors.length > 0) {
        throw new Error(result.errors.map((error) => error.message).join("\n"));
    }
    return result.code;
}

/**
 * Writes a file and formats it with oxfmt
 * @param {string} filePath - Path to the file to write
 * @param {string} content - Content to write
 * @param {boolean} [format=true] - Whether to format the file
 * @param {boolean} [crlf=false] - Whether to use CRLF line endings
 * @returns {Promise<boolean>} True if formatting succeeded, false otherwise
 */
async function writeAndFormat(filePath, content, format = true, crlf = false) {
    let finalContent = content;
    if (format) {
        try {
            finalContent = await formatContent(filePath, finalContent);
        } catch (error) {
            await fs.writeFile(
                filePath,
                crlf ? finalContent.replace(/\r?\n/g, CRLF) : finalContent,
            );
            return false;
        }
    }

    if (crlf) {
        finalContent = finalContent.replace(/\r?\n/g, CRLF);
    }

    await fs.writeFile(filePath, finalContent);
    return true;
}

/**
 * Writes a JSON file and formats it with oxfmt
 * @param {string} filePath - Path to the file to write
 * @param {Object} data - JSON data to write
 * @param {number} indent - Number of spaces for indentation (default: 2)
 * @returns {Promise<boolean>} True if formatting succeeded, false otherwise
 */
async function writeJsonAndFormat(filePath, data, indent = 2) {
    const content = JSON.stringify(data, null, indent);
    return await writeAndFormat(filePath, content, true, false);
}

module.exports = {
    formatContent,
    writeAndFormat,
    writeJsonAndFormat,
};
