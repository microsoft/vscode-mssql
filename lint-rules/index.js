module.exports = {
    meta: {
        name: "custom-rules",
    },
    rules: {
        "banned-imports": require("./banned-imports"),
        "extension-toolkit-layering": require("./extension-toolkit-layering"),
        "no-direct-l10n": require("./no-direct-l10n"),
    },
};
