import { ProviderConfig, ProviderName, ProviderSnapshot, SessionState } from "../types.js";
import { ProviderDefinition } from "./base.js";
import { GarminProvider } from "./garmin-provider.js";
import { StravaProvider } from "./strava-provider.js";

export class ProviderRegistry {
  private readonly providers: Record<ProviderName, ProviderDefinition>;

  constructor(config: ProviderConfig, fetchImpl: typeof fetch = fetch) {
    this.providers = {
      strava: new StravaProvider(config.strava, fetchImpl),
      garmin: new GarminProvider(config.garmin, fetchImpl)
    };
  }

  get(name: ProviderName): ProviderDefinition {
    return this.providers[name];
  }

  getSnapshots(session: SessionState): ProviderSnapshot[] {
    return Object.values(this.providers).map((provider) => provider.getSnapshot(session));
  }
}
