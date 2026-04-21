import { GarminProvider } from "./garmin-provider.js";
import { StravaProvider } from "./strava-provider.js";
export class ProviderRegistry {
    providers;
    constructor(config, fetchImpl = fetch) {
        this.providers = {
            strava: new StravaProvider(config.strava, fetchImpl),
            garmin: new GarminProvider(config.garmin, fetchImpl)
        };
    }
    get(name) {
        return this.providers[name];
    }
    getSnapshots(session) {
        return Object.values(this.providers).map((provider) => provider.getSnapshot(session));
    }
}
