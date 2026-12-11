import js from "@eslint/js";
import ts from "typescript-eslint";

export default [
  { ignores: ["out/**", "samples/**"] },
  js.configs.recommended,
  ...ts.configs.recommended,
];
