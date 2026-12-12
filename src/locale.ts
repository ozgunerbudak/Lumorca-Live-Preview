import * as vscode from "vscode";
import { selectLanguage, translate } from "./i18n";

export function language() {
  return selectLanguage(
    vscode.workspace.getConfiguration("lumorca").get("language"),
    vscode.env.language,
  );
}

export function ui(key: string, ...values: unknown[]): string {
  return translate(language(), key, ...values);
}
