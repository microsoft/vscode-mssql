import { useEffect, useState } from "react";

import { checkApi, onApiWaking } from "./api";

type ApiStatus = "checking" | "waking up" | "online" | "offline";

export function App() {
    const [apiStatus, setApiStatus] = useState<ApiStatus>("checking");
    const isLocal = import.meta.env.DEV;

    useEffect(() => {
        // The free database pauses when idle; the first check after a pause can take a minute.
        const unsubscribe = onApiWaking((waking) => waking && setApiStatus("waking up"));
        void checkApi().then((ok) => setApiStatus(ok ? "online" : "offline"));
        return unsubscribe;
    }, []);

    return (
        <main className="shell">
            <header className="topbar">
                <div>
                    <h1>{{appName}}</h1>
                    <p className="subtitle">{{description}}</p>
                </div>
                <div className="badges">
                    <span className="badge">
                        {isLocal ? "Local test user" : "Signed in with Entra"}
                    </span>
                    <span className={`badge status-${apiStatus.replace(" ", "-")}`}>API: {apiStatus}</span>
                </div>
            </header>
            <section className="card">
                <h2>Ready for your schema and UI</h2>
                <p>
                    This static React + Vite shell talks to Data API builder at same-origin{" "}
                    <code>/api</code>. Ask your coding agent to run{" "}
                    <code>sqlapps_apply_schema</code> and build your pages here.
                </p>
            </section>
        </main>
    );
}
