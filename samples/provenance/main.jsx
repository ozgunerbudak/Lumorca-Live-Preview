import React from "react";
import { createRoot } from "react-dom/client";
import { Dashboard } from "./revenue.tsx";

createRoot(document.getElementById("root")).render(
  <main data-lumorca-key="root">
    <Dashboard showDetails />
  </main>,
);
