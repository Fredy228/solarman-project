import { Telegraf, TelegramError } from 'telegraf';
import { TelegramPolling } from './telegram.polling';

describe('TelegramPolling', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('allows startup without a token', () => {
    const polling = new TelegramPolling();
    polling.onApplicationBootstrap();
    expect(jest.getTimerCount()).toBe(0);
    polling.onModuleDestroy();
  });

  it('survives getMe 401 and cancels retries on shutdown', async () => {
    const bot = new Telegraf('test');
    const getMe = jest
      .spyOn(bot.telegram, 'getMe')
      .mockRejectedValue(
        new TelegramError({ error_code: 401, description: 'Unauthorized' }),
      );
    const polling = new TelegramPolling(bot);
    expect(polling.onApplicationBootstrap()).toBeUndefined();
    await jest.advanceTimersByTimeAsync(299999);
    expect(getMe).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(1);
    expect(getMe).toHaveBeenCalledTimes(2);
    polling.onModuleDestroy();
    expect(() => bot.stop()).not.toThrow();
    await jest.advanceTimersByTimeAsync(300000);
    expect(getMe).toHaveBeenCalledTimes(2);
  });

  it('retries a temporary failure without starting duplicate polling', async () => {
    const bot = new Telegraf('test');
    const launch = jest
      .spyOn(bot, 'launch')
      .mockRejectedValueOnce(new Error('network unavailable'))
      .mockImplementation(() => new Promise<void>(() => {}));
    const polling = new TelegramPolling(bot);
    polling.onApplicationBootstrap();
    await jest.advanceTimersByTimeAsync(30000);
    expect(launch).toHaveBeenCalledTimes(2);
    await jest.advanceTimersByTimeAsync(120000);
    expect(launch).toHaveBeenCalledTimes(2);
    polling.onModuleDestroy();
  });
});
