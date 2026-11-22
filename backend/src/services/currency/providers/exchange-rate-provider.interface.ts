export interface ExchangeRateProvider {
  readonly name: string;

  getRate(): Promise<string>;
}
