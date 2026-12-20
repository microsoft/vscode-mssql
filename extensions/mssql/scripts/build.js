const { spawn } = require("child_process");
const path = require("path");

const isProd = process.argv.includes("--prod");
const extensionDirectory = path.resolve(__dirname, "..");
const { scripts } = require(path.join(extensionDirectory, "package.json"));

// Runs a package.json script's command directly instead of through `npm run`. Starting npm takes
// seconds on Windows, and the build starts several scripts.
function runScript(scriptName, args = []) {
    const command = [scripts[scriptName], ...args].join(" ");
    const binPaths = [extensionDirectory, path.resolve(extensionDirectory, "../..")].map((dir) =>
        path.join(dir, "node_modules", ".bin"),
    );
    const env = { ...process.env };
    const pathKey = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
    env[pathKey] = [...binPaths, env[pathKey]].join(path.delimiter);

    return new Promise((resolve, reject) => {
        const child = spawn(command, {
            cwd: extensionDirectory,
            env,
            shell: true,
            stdio: "inherit",
        });
        child.on("error", reject);
        child.on("close", (code) =>
            code === 0 ? resolve() : reject(new Error(`${scriptName} exited with code ${code}`)),
        );
    });
}

async function main() {
    const bundleArgs = isProd ? ["--prod"] : [];

    // The steps write separate outputs: test resources, translation files, type-check output, and
    // the bundles. So they all run in parallel.
    await Promise.all([
        runScript("build:copy-assets"),
        runScript("build:runtime-localization"),
        runScript("build:extension"),
        runScript("build:extension-bundle", bundleArgs),
        runScript("build:webviews"),
        runScript("build:webviews-bundle", bundleArgs),
        runScript("build:notebook-renderer-bundle", bundleArgs),
    ]);
}

main().catch((error) => {
    console.error(error.message);
    process.exit(1);
});
