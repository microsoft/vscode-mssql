"use strict";
const path = require("path");

function toPosix(p) {
    return p.split(path.sep).join("/"); // turns "\" → "/"
}

const webviewsDirectory = /\/src\/webviews\//;
const sharedInterfacesDirectory = /\/src\/sharedInterfaces\//;

module.exports = {
    meta: {
        type: "suggestion",
        docs: {
            description: "Enforce import boundaries between extension, webview, and shared code",
            category: "Imports",
            recommended: false,
        },
        fixable: null,
        schema: [], // no options
    },
    create: function (context) {
        return {
            ImportDeclaration(node) {
                const importSource = node.source.value;
                const filePath = toPosix(context.getFilename());

                // Only a relative import can reach another folder of this extension.
                const resolvedImport = importSource.startsWith(".")
                    ? toPosix(path.resolve(path.dirname(filePath), importSource))
                    : undefined;

                const isFileInWebviews = webviewsDirectory.test(filePath);
                const isFileInSharedInterfaces = sharedInterfacesDirectory.test(filePath);
                const isFileInTest = /\/test\//.test(filePath);
                const isImportFromWebviews =
                    resolvedImport !== undefined && webviewsDirectory.test(resolvedImport);
                const isImportFromVscodeClient = /vscode-languageclient/.test(importSource);

                // Importing *webviews* from outside webviews
                if (isImportFromWebviews && !isFileInWebviews && !isFileInTest) {
                    context.report({
                        node,
                        message:
                            "Importing from 'webviews' is not allowed outside the webviews directory (except in test).",
                    });
                }

                // Importing *vscode-languageclient* inside forbidden folders
                if ((isFileInWebviews || isFileInSharedInterfaces) && isImportFromVscodeClient) {
                    context.report({
                        node,
                        message:
                            "Use 'vscode-jsonrpc/browser' instead of 'vscode-languageclient' inside webviews or sharedInterfaces",
                    });
                }

                // Importing extension code (non-sharedInterfaces src/) from webview code
                if (isFileInWebviews && resolvedImport !== undefined) {
                    const isImportInSrc = /\/src\//.test(resolvedImport);
                    const isImportInSharedInterfaces =
                        sharedInterfacesDirectory.test(resolvedImport);

                    if (isImportInSrc && !isImportInSharedInterfaces && !isImportFromWebviews) {
                        context.report({
                            node,
                            message:
                                "Webview code cannot import extension code. Only imports from 'sharedInterfaces' are allowed.",
                        });
                    }
                }
            },
        };
    },
};
