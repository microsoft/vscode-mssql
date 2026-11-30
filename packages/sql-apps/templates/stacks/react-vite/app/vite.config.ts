import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const dabTarget = process.env.SQLAPPS_DAB_URL ?? "http://127.0.0.1:5000";

export default defineConfig({
    plugins: [react()],
    server: {
        port: Number(process.env.PORT ?? 5173),
        proxy: {
            "/api": {
                target: dabTarget,
                changeOrigin: true,
            },
            "/health": {
                target: dabTarget,
                changeOrigin: true,
            },
        },
    },
});
