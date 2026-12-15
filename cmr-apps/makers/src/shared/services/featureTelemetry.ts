/**
 * Feature telemetry for the CMR app.
 *
 * The code app sent these events to the LogFeatureTelemetry cloud flow. The
 * CMR app has no flow data source yet, so the calls are accepted and dropped.
 * The exported API matches the code app so feature code doesn't change.
 */

export function markTelemetryReady(): void {}

export function logFeatureOpen(featureName: string, featureLabel: string): void {
  void featureName;
  void featureLabel;
}

export function logFeatureEvent(featureName: string, featureLabel: string): void {
  void featureName;
  void featureLabel;
}