"use client";

import { useState } from "react";

export default function Preview() {
  const [count, setCount] = useState(0);
  return (
    <main>
      <h1>Lumorca Next.js örneği</h1>
      <button onClick={() => setCount(count + 1)}>Sayaç {count}</button>
    </main>
  );
}
