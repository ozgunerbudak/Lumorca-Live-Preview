import React from "react";

function Card({ title }: { title: string }) {
  return <article data-lumorca-key="revenue-card">{title}</article>;
}

export function Dashboard({ showDetails }: { showDetails: boolean }) {
  return (
    <section data-lumorca-key="dashboard">
      <Card title="Current quarter" />
      <Card title="Previous quarter" />
      {showDetails && (
        <aside data-lumorca-key="details">Quarterly figures</aside>
      )}
    </section>
  );
}
