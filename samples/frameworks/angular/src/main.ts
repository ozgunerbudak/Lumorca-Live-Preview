import { Component } from "@angular/core";
import { bootstrapApplication } from "@angular/platform-browser";

@Component({
  selector: "preview-root",
  template: "<h1>Lumorca Angular fixture</h1>",
})
class Preview {}

void bootstrapApplication(Preview);
