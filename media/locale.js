"use strict";

globalThis.LumorcaText = (key, ...values) => {
  const catalog = globalThis.LumorcaLocale?.messages ?? {};
  const value = Object.hasOwn(catalog, key) ? catalog[key] : key;
  return value.replace(/\{(\d+)\}/g, (token, id) =>
    String(values[Number(id)] ?? token),
  );
};
