/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import * as fs from "node:fs";
import * as path from "node:path";

const TEXT_EXTENSIONS = new Set([
    ".json",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".html",
    ".css",
    ".md",
    ".sql",
    ".yml",
    ".yaml",
    ".bicep",
    ".bicepparam",
    ".txt",
    ".gitignore",
    ".gitkeep",
    ".cs",
    ".csproj",
    ".razor",
    ".conf",
]);

export function substituteTokens(content: string, tokens: Record<string, string>): string {
    return content.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key: string) => {
        return Object.prototype.hasOwnProperty.call(tokens, key) ? tokens[key] : match;
    });
}

function isTextFile(filePath: string): boolean {
    const base = path.basename(filePath);
    if (base.startsWith("Dockerfile") || base === ".gitignore" || base === ".gitkeep") {
        return true;
    }
    return TEXT_EXTENSIONS.has(path.extname(filePath).toLowerCase());
}

/**
 * Copies a boilerplate directory into targetDir, replacing {{token}} placeholders in text files.
 * Returns the list of created file paths relative to targetDir.
 */
export function copyTemplateDirectory(
    sourceDir: string,
    targetDir: string,
    tokens: Record<string, string>,
): string[] {
    if (!fs.existsSync(sourceDir)) {
        throw new Error(`Template directory does not exist: ${sourceDir}`);
    }
    fs.mkdirSync(targetDir, { recursive: true });
    const createdFiles: string[] = [];

    const walk = (currentSource: string, currentTarget: string): void => {
        const entries = fs.readdirSync(currentSource, { withFileTypes: true });
        for (const entry of entries) {
            const srcPath = path.join(currentSource, entry.name);
            const destPath = path.join(currentTarget, entry.name);
            if (entry.isDirectory()) {
                fs.mkdirSync(destPath, { recursive: true });
                walk(srcPath, destPath);
            } else if (entry.isFile()) {
                if (isTextFile(srcPath)) {
                    const raw = fs.readFileSync(srcPath, "utf8");
                    const rendered = substituteTokens(raw, tokens);
                    fs.writeFileSync(destPath, rendered, "utf8");
                } else {
                    fs.copyFileSync(srcPath, destPath);
                }
                createdFiles.push(path.relative(targetDir, destPath));
            }
        }
    };

    walk(sourceDir, targetDir);
    return createdFiles;
}
