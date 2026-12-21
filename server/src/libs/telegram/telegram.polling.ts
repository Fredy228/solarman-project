import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Optional,
} from '@nestjs/common';
import { InjectBot } from 'nestjs-telegraf';
import { Telegraf, TelegramError } from 'telegraf';

@Injectable()
export class TelegramPolling
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(TelegramPolling.name);
  private retry?: NodeJS.Timeout;
  private stopping = false;

  constructor(@Optional() @InjectBot() private readonly bot?: Telegraf) {}

  onApplicationBootstrap() {
    // launch() runs for the lifetime of polling. Never block HTTP startup on it.
    if (this.bot) void this.launch(this.bot);
  }

  private async launch(bot: Telegraf) {
    try {
      await bot.launch();
    } catch (error) {
      if (this.stopping) return;
      const apiError = error instanceof TelegramError ? error : undefined;
      const unauthorized = apiError?.code === 401;
      const seconds = Math.max(
        unauthorized ? 300 : 30,
        apiError?.parameters?.retry_after ?? 0,
      );
      // Network errors may include the bot token in the request URL.
      const reason = unauthorized
        ? '401 Unauthorized, check TELEGRAM_TOKEN'
        : (apiError?.code ?? 'connection error');
      this.logger.warn(
        `Telegram polling failed (${reason}). Retrying in ${seconds}s.`,
      );
      this.retry = setTimeout(() => void this.launch(bot), seconds * 1000);
    }
  }

  onModuleDestroy() {
    this.stopping = true;
    clearTimeout(this.retry);

    // nestjs-telegraf calls stop() unconditionally on shutdown, even when
    // getMe failed before Telegraf created its polling instance.
    if (!this.bot) return;
    const bot = this.bot;
    const stop = bot.stop.bind(bot) as Telegraf['stop'];
    this.bot.stop = (reason) => {
      try {
        stop(reason);
      } catch (error) {
        if (
          !(error instanceof Error && error.message === 'Bot is not running!')
        )
          throw error;
      }
    };
  }
}
