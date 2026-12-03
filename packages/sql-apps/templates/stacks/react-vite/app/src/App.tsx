import { useEffect, useState } from "react";

import { checkApi, onApiWaking } from "./api";
import { registry } from "./generated/api";
import { AppShell, type AppStatus } from "./kit";
import { screens } from "./screens";
import { theme } from "./theme";

const appName = "{{appName}}";
const description = {{descriptionJson}};

export function App() {
    const [status, setStatus] = useState<AppStatus>({ label: "Connecting…", tone: "busy" });

    useEffect(() => {
        // The free database pauses when idle; the first check after a pause can take a minute.
        const unsubscribe = onApiWaking(
            (waking) => waking && setStatus({ label: "Waking up the database…", tone: "busy" }),
        );
        void checkApi().then((ok) =>
            setStatus(ok ? { label: "Online", tone: "ok" } : { label: "API offline", tone: "bad" }),
        );
        return unsubscribe;
    }, []);

    // The layout, the accent color, and the navigation come from theme.ts and the kit. Add your
    // own screens in src/screens: they come first in the navigation.
    return (
        <AppShell
            name={appName}
            description={description}
            theme={theme}
            registry={registry}
            screens={screens}
            status={status}
            user={import.meta.env.DEV ? "Local test user" : "Signed in with Entra"}
        />
    );
}
