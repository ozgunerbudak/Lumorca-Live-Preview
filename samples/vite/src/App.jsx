import React, { useState } from "react";

export default function App() {
  const [count, setCount] = useState(0);
  return (
    <main>
      <h1 data-lumorca-key="vite-heading">Lumorca Vite sample</h1>
      <p>Change this text and save to try React Fast Refresh.</p>
      <button
        data-lumorca-key="vite-counter"
        onClick={() => setCount(count + 1)}
      >
        Count {count}
      </button>
    </main>
  );
}
