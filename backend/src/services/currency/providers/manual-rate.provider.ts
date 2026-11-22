import type { ExchangeRateProvider } from "./exchange-rate-provider.interface";

class ManualRateProvider implements ExchangeRateProvider {
  readonly name = "manual";

  async getRate(): Promise<string> {
    throw new Error(
      "Manual rate provider does not fetch rates. Rates must be supplied manually.",
    );
  }
}

export default new ManualRateProvider();
