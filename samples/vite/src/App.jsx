import React, { useState } from "react";

export default function App() {
  const [count, setCount] = useState(0);
  return (
    <main>
      <h1>Lumorca Vite sample</h1>
      <p>Change this text and save to try React Fast Refresh.</p>
      <button onClick={() => setCount(count + 1)}>Count {count}</button>
    </main>
  );
}
