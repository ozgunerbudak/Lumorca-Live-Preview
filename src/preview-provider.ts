/** Common lifecycle. Presentation and native tools belong to the provider. */
export interface PreviewProvider<Surface> {
  readonly kind: "web" | "desktop" | "mobile";
  readonly surface: Surface;
  readonly capabilities: PreviewCapabilities;
  dispose(): void;
}

/** Coordinates in a provider's logical display units, before editor scaling. */
export interface PreviewRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PreviewCapabilities {
  interaction: boolean;
  regionSelection: boolean;
  elementSelection: "cooperative" | "unavailable";
  sourceProvenance: "verified" | "unavailable";
}
