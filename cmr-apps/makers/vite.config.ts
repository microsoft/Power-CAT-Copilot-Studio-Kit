import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copilotManagedRuntime } from "@microsoft/cmr-apps-vite-plugin";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), copilotManagedRuntime()],
  build: {
    // CMR can't load images from URLs relative to the script, so build imported images into the code.
    assetsInlineLimit: () => true,
  },
});
