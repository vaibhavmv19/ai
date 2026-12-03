import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/manrope";
import "@fontsource-variable/space-grotesk";
import "./index.css";
import App from "./App.jsx";

// StrictMode is intentionally omitted: this app measures real interaction
// effects, and development-only double mounts would double-count signals.
ReactDOM.createRoot(document.getElementById("root")).render(<App />);
