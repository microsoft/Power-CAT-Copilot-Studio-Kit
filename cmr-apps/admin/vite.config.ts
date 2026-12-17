import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copilotManagedRuntime } from "@microsoft/cmr-apps-vite-plugin";
import { offlineViewerPlugin } from "./build/offline-viewer-plugin.ts";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), copilotManagedRuntime(), offlineViewerPlugin()],
  build: {
    // CMR can't load images from URLs relative to the script, so build imported images into the code.
    assetsInlineLimit: () => true,
  },
});
